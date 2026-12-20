import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { CreditsService } from '../credits/credits.service.js';
import { sha256 } from '../common/utils/crypto.js';
import { formatBrl, planCatalog } from '../billing/plans.js';
import type { Order, Referral } from '../generated/prisma/client.js';
import type { ReferralStatus } from '../generated/prisma/enums.js';

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE_LENGTH = 8;
const NUDGE_COOLDOWN_MS = 20 * 60 * 60 * 1000;
const GUEST_LIMIT = 60;

type GuestIdentity = { name: string | null; email: string; avatarUrl: string | null };

export interface ReferralGuestView {
  id: string;
  status: ReferralStatus;
  name: string | null;
  avatarUrl: string | null;
  initials: string;
  rewardCents: number;
  visitedAt: string;
  joinedAt: string | null;
  convertedAt: string | null;
  nudgedAt: string | null;
  nudgeCount: number;
  canNudge: boolean;
}

export interface ReferralOverview {
  code: string;
  url: string;
  shareText: string;
  rewardCents: number;
  rewardLabel: string;
  targetPriceCents: number;
  targetPriceLabel: string;
  creditCents: number;
  creditLabel: string;
  pendingCents: number;
  counts: { visits: number; joined: number; converted: number };
  guests: ReferralGuestView[];
}

export interface VisitorMeta {
  ip?: string;
  userAgent?: string;
}

@Injectable()
export class ReferralsService {
  private readonly logger = new Logger(ReferralsService.name);

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly credits: CreditsService,
  ) {}

  get rewardCents(): number {
    return this.env.referral.rewardCents;
  }

  get targetPriceCents(): number {
    const plans = planCatalog({ trialDays: this.env.trialDays, referralRewardCents: this.rewardCents });
    return plans.find((plan) => plan.code === this.env.referral.rewardPlan)?.priceCents ?? 0;
  }

  linkFor(code: string): string {
    return `${this.env.publicUrl}/convite/${code}`;
  }

  async overview(userId: string): Promise<ReferralOverview> {
    const code = await this.ensureCode(userId);
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { trafficCreditCents: true } });
    const referrals = await this.prisma.referral.findMany({
      where: { hostId: userId },
      orderBy: [{ convertedAt: 'desc' }, { joinedAt: 'desc' }, { visitedAt: 'desc' }],
      include: { guest: { select: { name: true, email: true, avatarUrl: true } } },
      take: GUEST_LIMIT,
    });

    const joined = referrals.filter((referral) => referral.status === 'JOINED');
    const counts = {
      visits: referrals.length,
      joined: joined.length,
      converted: referrals.filter((referral) => referral.status === 'CONVERTED').length,
    };

    return {
      code,
      url: this.linkFor(code),
      shareText: this.shareText(code),
      rewardCents: this.rewardCents,
      rewardLabel: formatBrl(this.rewardCents),
      targetPriceCents: this.targetPriceCents,
      targetPriceLabel: formatBrl(this.targetPriceCents),
      creditCents: user?.trafficCreditCents ?? 0,
      creditLabel: formatBrl(user?.trafficCreditCents ?? 0),
      pendingCents: counts.joined * this.rewardCents,
      counts,
      guests: referrals.filter((referral) => referral.status !== 'VISITED').map((referral) => this.guestView(referral)),
    };
  }

  async track(rawCode: string, meta: VisitorMeta): Promise<{ valid: boolean; hostName: string | null; rewardCents: number; rewardLabel: string }> {
    const code = rawCode.trim().toUpperCase();
    const host = await this.prisma.user.findUnique({
      where: { referralCode: code },
      select: { id: true, name: true, deletedAt: true, profile: { select: { displayName: true } } },
    });
    if (!host || host.deletedAt) {
      return { valid: false, hostName: null, rewardCents: this.rewardCents, rewardLabel: formatBrl(this.rewardCents) };
    }

    const visitorKey = this.visitorKey(code, meta);
    const seen = await this.prisma.referral.findFirst({
      where: { hostId: host.id, code, visitorKey, status: 'VISITED' },
      select: { id: true },
    });
    if (seen) {
      await this.prisma.referral.update({ where: { id: seen.id }, data: { visitedAt: new Date() } });
    } else {
      await this.prisma.referral.create({ data: { code, hostId: host.id, visitorKey, status: 'VISITED' } });
    }

    return {
      valid: true,
      hostName: host.profile?.displayName ?? host.name ?? null,
      rewardCents: this.rewardCents,
      rewardLabel: formatBrl(this.rewardCents),
    };
  }

  async attachGuest(guestId: string, rawCode: string, meta: VisitorMeta): Promise<void> {
    const code = rawCode.trim().toUpperCase();
    if (!code) return;

    const taken = await this.prisma.referral.findUnique({ where: { guestId }, select: { id: true } });
    if (taken) return;

    const host = await this.prisma.user.findUnique({ where: { referralCode: code }, select: { id: true, deletedAt: true } });
    if (!host || host.deletedAt || host.id === guestId) return;

    const guest = await this.prisma.user.findUnique({
      where: { id: guestId },
      select: { name: true, email: true, avatarUrl: true },
    });

    const visitorKey = this.visitorKey(code, meta);
    const pending = await this.prisma.referral.findFirst({
      where: { hostId: host.id, code, guestId: null, status: 'VISITED', visitorKey },
      orderBy: { visitedAt: 'desc' },
      select: { id: true },
    });

    const now = new Date();
    const referral = pending
      ? await this.prisma.referral.update({ where: { id: pending.id }, data: { guestId, status: 'JOINED', joinedAt: now } })
      : await this.prisma.referral.create({
          data: { code, hostId: host.id, guestId, visitorKey, status: 'JOINED', visitedAt: now, joinedAt: now },
        });

    await this.notifications.push({
      userId: host.id,
      type: 'REFERRAL_JOINED',
      titleKey: 'notify.referralJoined.title',
      bodyKey: 'notify.referralJoined.body',
      params: { name: this.shortName(guest) ?? '', reward: formatBrl(this.rewardCents) },
      referralId: referral.id,
    });
    this.logger.log(`Referral ${referral.id}: guest joined through ${code}`);
  }

  async settlePaidOrder(order: Order): Promise<void> {
    if (order.plan !== this.env.referral.rewardPlan) return;

    const referral = await this.prisma.referral.findUnique({
      where: { guestId: order.userId },
      include: { guest: { select: { name: true, email: true, avatarUrl: true } } },
    });
    if (!referral || referral.status === 'CONVERTED') return;

    const reward = this.rewardCents;
    await this.prisma.referral.update({
      where: { id: referral.id },
      data: { status: 'CONVERTED', convertedAt: new Date(), rewardCents: reward },
    });
    const host = await this.credits.earn(referral.hostId, 'REFERRAL', reward, { note: `referral ${referral.id}` });

    await this.notifications.push({
      userId: referral.hostId,
      type: 'REFERRAL_CONVERTED',
      titleKey: 'notify.referralConverted.title',
      bodyKey: 'notify.referralConverted.body',
      params: {
        name: this.shortName(referral.guest) ?? '',
        reward: formatBrl(reward),
        balance: host.availableLabel,
      },
      referralId: referral.id,
    });
    this.logger.log(`Referral ${referral.id} converted: ${formatBrl(reward)} credited to host ${referral.hostId}`);
  }

  async nudge(hostId: string, referralId: string): Promise<{ guest: ReferralGuestView; shareText: string }> {
    const referral = await this.prisma.referral.findFirst({
      where: { id: referralId, hostId },
      include: {
        guest: { select: { name: true, email: true, avatarUrl: true } },
        host: { select: { name: true, referralCode: true } },
      },
    });
    if (!referral) throw new NotFoundException('Referral not found');
    if (referral.status !== 'JOINED' || !referral.guestId) {
      throw new BadRequestException('Essa indicação não está esperando a assinatura.');
    }
    if (referral.nudgedAt && Date.now() - referral.nudgedAt.getTime() < NUDGE_COOLDOWN_MS) {
      throw new BadRequestException('Você já lembrou essa pessoa hoje. Tente de novo amanhã.');
    }

    const updated = await this.prisma.referral.update({
      where: { id: referral.id },
      data: { nudgedAt: new Date(), nudgeCount: { increment: 1 } },
      include: { guest: { select: { name: true, email: true, avatarUrl: true } } },
    });

    await this.notifications.push({
      userId: referral.guestId,
      type: 'REFERRAL_NUDGE',
      titleKey: 'notify.referralNudge.title',
      bodyKey: 'notify.referralNudge.body',
      params: { name: referral.host.name?.trim().split(/\s+/)[0] ?? '', price: formatBrl(this.targetPriceCents) },
      referralId: referral.id,
    });

    return {
      guest: this.guestView(updated),
      shareText: this.nudgeText(this.shortName(updated.guest), referral.host.referralCode),
    };
  }

  private async ensureCode(userId: string): Promise<string> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { referralCode: true } });
    if (!user) throw new NotFoundException('User not found');
    if (user.referralCode) return user.referralCode;

    for (let attempt = 0; attempt < 6; attempt += 1) {
      const code = Array.from(randomBytes(CODE_LENGTH), (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');
      const clash = await this.prisma.user.findUnique({ where: { referralCode: code }, select: { id: true } });
      if (clash) continue;
      const updated = await this.prisma.user.update({ where: { id: userId }, data: { referralCode: code }, select: { referralCode: true } });
      return updated.referralCode!;
    }
    throw new BadRequestException('Could not allocate a referral code, try again');
  }

  private guestView(referral: Referral & { guest?: GuestIdentity | null }): ReferralGuestView {
    const name = this.shortName(referral.guest);
    const cooled = !referral.nudgedAt || Date.now() - referral.nudgedAt.getTime() >= NUDGE_COOLDOWN_MS;
    return {
      id: referral.id,
      status: referral.status,
      name,
      avatarUrl: referral.guest?.avatarUrl ?? null,
      initials: this.initials(name, referral.guest?.email),
      rewardCents: referral.status === 'CONVERTED' ? referral.rewardCents : this.rewardCents,
      visitedAt: referral.visitedAt.toISOString(),
      joinedAt: referral.joinedAt?.toISOString() ?? null,
      convertedAt: referral.convertedAt?.toISOString() ?? null,
      nudgedAt: referral.nudgedAt?.toISOString() ?? null,
      nudgeCount: referral.nudgeCount,
      canNudge: referral.status === 'JOINED' && cooled,
    };
  }

  private shortName(guest?: GuestIdentity | null): string | null {
    if (!guest) return null;
    const parts = guest.name?.trim().split(/\s+/).filter(Boolean) ?? [];
    if (parts.length === 0) return guest.email.split('@')[0] ?? null;
    if (parts.length === 1) return parts[0]!;
    return `${parts[0]} ${parts[parts.length - 1]![0]!.toUpperCase()}.`;
  }

  private initials(name: string | null, email?: string): string {
    const parts = (name ?? email ?? '').trim().split(/[\s@.]+/).filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '·';
  }

  private shareText(code: string): string {
    return `Montei minha página no LoopGate e ficou absurda. Cria a sua por aqui: ${this.linkFor(code)}`;
  }

  private nudgeText(name: string | null, code: string | null): string {
    const link = code ? this.linkFor(code) : this.env.publicUrl;
    const greeting = name ? `${name}, ` : '';
    return `${greeting}sua página no LoopGate já está de pé — falta só assinar o plano de ${formatBrl(this.targetPriceCents)} pra liberar tudo. Dá uma olhada: ${link}`;
  }

  private visitorKey(code: string, meta: VisitorMeta): string {
    return sha256(`${code}|${meta.ip ?? ''}|${meta.userAgent ?? ''}`).slice(0, 32);
  }
}
