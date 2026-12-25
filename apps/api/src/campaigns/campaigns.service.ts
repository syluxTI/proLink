import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreditsService } from '../credits/credits.service.js';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { formatBrl } from '../billing/plans.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RendersService } from '../renders/renders.service.js';
import { CampaignLauncherService } from './launcher/campaign-launcher.service.js';
import { CampaignReportService } from './launcher/campaign-report.service.js';
import { normalizeTimezone } from './launcher/timezone.js';
import { AdChannel, CampaignStatus } from '../generated/prisma/enums.js';
import { Prisma } from '../generated/prisma/client.js';
import {
  AD_AUTHORIZATION_TERM,
  AD_AUTHORIZATION_VERSION,
  authorizationAccepted,
  authorizationComplete,
  authorizationConsents,
} from './authorization.js';
import { assetsComplete, type LaunchCandidate, missingForLaunch } from './launch-readiness.js';
import { AD_LANGUAGE_KEYS, AGE_MAX, AGE_MIN, type AuthorizeCampaignDto, type SaveCampaignDto } from './dto/campaign.dto.js';

const CHANNELS: AdChannel[] = ['GOOGLE_ADS', 'YOUTUBE', 'INSTAGRAM', 'FACEBOOK'];

const EDITABLE: CampaignStatus[] = ['DRAFT', 'REJECTED'];

const campaignSelect = {
  id: true,
  status: true,
  videoLinkId: true,
  budgetCents: true,
  heldCents: true,
  spentCents: true,
  city: true,
  region: true,
  radiusKm: true,
  language: true,
  ageMin: true,
  ageMax: true,
  adCopy: true,
  aiCopyAllowed: true,
  businessName: true,
  finalUrl: true,
  searchThemes: true,
  assetsReadyAt: true,
  generatedCopy: true,
  imageAssets: true,
  authorizedAt: true,
  authorizationVersion: true,
  imageRightsAcceptedAt: true,
  policyAcceptedAt: true,
  spendAuthorizedAt: true,
  startsAt: true,
  endsAt: true,
  timezone: true,
  launchedAt: true,
  lastSyncedAt: true,
  reviewNote: true,
  submittedAt: true,
  reviewedAt: true,
  createdAt: true,
  updatedAt: true,
  channels: {
    select: {
      channel: true,
      active: true,
      objective: true,
      interests: true,
      utm: true,
      utmCampaign: true,
      ga4Id: true,
      googleAdsId: true,
      metaPixelId: true,
      launchStatus: true,
      externalStatus: true,
      launchError: true,
      launchedAt: true,
      spentCents: true,
      impressions: true,
      reach: true,
      clicks: true,
      lastSyncedAt: true,
    },
  },
} as const;

const reviewSelect = {
  ...campaignSelect,
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      avatarUrl: true,
      trafficCreditCents: true,
      trafficHeldCents: true,
      profile: { select: { username: true, displayName: true } },
    },
  },
} as const;

const REVIEW_LIMIT = 100;

type ReviewCampaign = Prisma.CampaignGetPayload<{ select: typeof reviewSelect }>;

type ViewCandidate = Omit<LaunchCandidate, 'channels'> & { channels: { channel: AdChannel; active: boolean }[] };

interface BriefingFields {
  city: string | null;
  region: string | null;
  radiusKm: number | null;
  language: string | null;
  ageMin: number | null;
  ageMax: number | null;
  adCopy: string | null;
  aiCopyAllowed: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
}

@Injectable()
export class CampaignsService {
  private readonly logger = new Logger(CampaignsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly credits: CreditsService,
    private readonly notifications: NotificationsService,
    private readonly renders: RendersService,
    private readonly launcher: CampaignLauncherService,
    private readonly reports: CampaignReportService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  get minimumCents(): number {
    return this.env.trafficMinCampaignCents;
  }

  async current(userId: string) {
    const existing = await this.prisma.campaign.findFirst({
      where: { userId, status: { in: EDITABLE } },
      orderBy: { updatedAt: 'desc' },
      select: campaignSelect,
    });
    if (existing) return this.view(existing);
    const created = await this.prisma.campaign.create({
      data: {
        userId,
        budgetCents: 0,
        channels: { create: CHANNELS.map((channel) => ({ channel })) },
      },
      select: campaignSelect,
    });
    return this.view(created);
  }

  async save(userId: string, dto: SaveCampaignDto) {
    const campaign = await this.editable(userId);
    const startsAt = this.parseDate(dto.startsAt, 'startsAt');
    const endsAt = this.parseDate(dto.endsAt, 'endsAt');
    if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime()) {
      throw new BadRequestException('A data final precisa ser depois da data inicial.');
    }
    const ageMin = dto.ageMin ?? null;
    const ageMax = dto.ageMax ?? null;
    if (ageMin !== null && ageMax !== null && ageMin > ageMax) {
      throw new BadRequestException('A idade mínima não pode ser maior que a máxima.');
    }
    const generatedCopy = dto.generatedCopy === undefined ? campaign.generatedCopy : (dto.generatedCopy ?? null);
    const imageAssets = dto.imageAssets === undefined ? campaign.imageAssets : (dto.imageAssets ?? null);
    const complete = assetsComplete({ generatedCopy, imageAssets });
    const assetsReadyAt = complete ? (campaign.assetsReadyAt ?? new Date()) : null;
    await this.prisma.$transaction(async (tx) => {
      await tx.campaign.update({
        where: { id: campaign.id },
        data: {
          videoLinkId: dto.videoLinkId ?? null,
          budgetCents: dto.budgetCents,
          city: dto.city ?? null,
          region: dto.region ?? null,
          radiusKm: dto.radiusKm ?? null,
          language: dto.language ?? null,
          ageMin,
          ageMax,
          adCopy: dto.adCopy ?? null,
          aiCopyAllowed: dto.aiCopyAllowed,
          businessName: dto.businessName ?? null,
          finalUrl: dto.finalUrl ?? null,
          searchThemes: (dto.searchThemes ?? []).map((theme) => theme.trim()).filter((theme) => theme.length > 0),
          ...(dto.generatedCopy === undefined
            ? {}
            : { generatedCopy: dto.generatedCopy === null ? Prisma.DbNull : { ...dto.generatedCopy } }),
          ...(dto.imageAssets === undefined ? {} : { imageAssets: dto.imageAssets === null ? Prisma.DbNull : { ...dto.imageAssets } }),
          assetsReadyAt,
          startsAt,
          endsAt,
          timezone: normalizeTimezone(dto.timezone),
          reviewNote: null,
        },
      });
      for (const channel of dto.channels) {
        await tx.campaignChannel.upsert({
          where: { campaignId_channel: { campaignId: campaign.id, channel: channel.channel } },
          create: {
            campaignId: campaign.id,
            channel: channel.channel,
            active: channel.active,
            objective: channel.objective,
            interests: channel.interests,
            utm: channel.utm,
            utmCampaign: channel.utmCampaign ?? null,
            ga4Id: channel.ga4Id ?? null,
            googleAdsId: channel.googleAdsId ?? null,
            metaPixelId: channel.metaPixelId ?? null,
          },
          update: {
            active: channel.active,
            objective: channel.objective,
            interests: channel.interests,
            utm: channel.utm,
            utmCampaign: channel.utmCampaign ?? null,
            ga4Id: channel.ga4Id ?? null,
            googleAdsId: channel.googleAdsId ?? null,
            metaPixelId: channel.metaPixelId ?? null,
          },
        });
      }
    });
    return this.byId(campaign.id);
  }

  async authorize(userId: string, dto: AuthorizeCampaignDto) {
    const campaign = await this.editable(userId);
    const now = new Date();
    const stamp = (flag: boolean | undefined, current: Date | null) => {
      if (flag === undefined) return current;
      return flag ? now : null;
    };
    const data = dto.accepted
      ? {
          authorizedAt: now,
          authorizationVersion: dto.version,
          policyAcceptedAt: stamp(dto.serving ?? true, campaign.policyAcceptedAt),
          imageRightsAcceptedAt: stamp(dto.imageRights, campaign.imageRightsAcceptedAt),
          spendAuthorizedAt: stamp(dto.spend, campaign.spendAuthorizedAt),
        }
      : {
          authorizedAt: null,
          authorizationVersion: null,
          policyAcceptedAt: null,
          imageRightsAcceptedAt: null,
          spendAuthorizedAt: null,
        };
    await this.prisma.campaign.update({ where: { id: campaign.id }, data });
    return this.byId(campaign.id);
  }

  async readiness(userId: string) {
    const campaign = await this.editable(userId);
    return this.readinessView(campaign);
  }

  async submit(userId: string) {
    const campaign = await this.editable(userId);
    this.assertBriefing(campaign);
    const missing = missingForLaunch(campaign, this.minimumCents);
    if (missing.length > 0) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: missing.join(' '),
        missing,
      });
    }
    const balance = await this.credits.balance(userId);
    if (balance.availableCents < campaign.budgetCents) {
      throw new BadRequestException('Crédito de tráfego insuficiente para esse orçamento.');
    }
    await this.credits.hold(userId, campaign.budgetCents, { campaignId: campaign.id, note: 'campaign submitted' });
    await this.prisma.campaign.update({
      where: { id: campaign.id },
      data: { status: 'REVIEW', submittedAt: new Date(), reviewNote: null },
    });
    this.logger.log(`Campaign ${campaign.id} submitted with ${formatBrl(campaign.budgetCents)} held for user ${userId}`);
    return this.byId(campaign.id);
  }

  async withdraw(userId: string, id: string) {
    const campaign = await this.prisma.campaign.findFirst({ where: { id, userId }, select: campaignSelect });
    if (!campaign) throw new NotFoundException('Campanha não encontrada.');
    if (campaign.status !== 'REVIEW' && campaign.status !== 'SCHEDULED') {
      throw new BadRequestException('Só dá para retirar uma campanha que ainda não entrou no ar.');
    }
    await this.launcher.dequeueForCampaign(campaign.id);
    if (campaign.heldCents > 0) {
      await this.credits.release(userId, campaign.heldCents, { campaignId: campaign.id, note: 'campaign withdrawn' });
    }
    await this.prisma.campaign.update({ where: { id: campaign.id }, data: { status: 'DRAFT', submittedAt: null } });
    return this.byId(campaign.id);
  }

  async history(userId: string) {
    const campaigns = await this.prisma.campaign.findMany({
      where: { userId, status: { notIn: EDITABLE } },
      orderBy: { updatedAt: 'desc' },
      take: 20,
      select: campaignSelect,
    });
    return campaigns.map((campaign) => this.view(campaign));
  }

  report(userId: string, id: string) {
    return this.reports.forOwner(userId, id);
  }

  async pause(userId: string, id: string) {
    await this.launcher.pause(id, 'advertiser', userId);
    return this.byId(id);
  }

  async resume(userId: string, id: string) {
    await this.launcher.resume(id, userId);
    return this.byId(id);
  }

  async relaunch(adminId: string, id: string) {
    const campaign = await this.prisma.campaign.findUnique({ where: { id }, select: { status: true } });
    if (!campaign) throw new NotFoundException('Campanha não encontrada.');
    if (campaign.status !== 'SCHEDULED' && campaign.status !== 'RUNNING') {
      throw new BadRequestException('Só dá para reprocessar o lançamento de uma campanha agendada ou no ar.');
    }
    const queued = await this.launcher.enqueueForCampaign(id);
    this.logger.log(`Campaign ${id} relaunch requested by admin ${adminId}, ${queued} channel(s) requeued`);
    return this.reviewById(id);
  }

  async pendingReview() {
    const campaigns = await this.prisma.campaign.findMany({
      where: { status: 'REVIEW' },
      orderBy: { submittedAt: 'asc' },
      take: REVIEW_LIMIT,
      select: reviewSelect,
    });
    return campaigns.map((campaign) => this.reviewView(campaign));
  }

  async approve(adminId: string, id: string) {
    await this.transition(id, 'SCHEDULED', { reviewedById: adminId, reviewNote: null });
    const campaign = await this.prisma.campaign.findUniqueOrThrow({
      where: { id },
      select: { userId: true, budgetCents: true },
    });
    await this.notifications.push({
      userId: campaign.userId,
      type: 'CAMPAIGN_APPROVED',
      titleKey: 'notify.campaignApproved.title',
      bodyKey: 'notify.campaignApproved.body',
      params: { budget: formatBrl(campaign.budgetCents) },
      campaignId: id,
    });
    await this.renders.enqueueForCampaign(id);
    await this.launcher.enqueueForCampaign(id);
    this.logger.log(`Campaign ${id} approved by admin ${adminId}`);
    return this.reviewById(id);
  }

  async reject(adminId: string, id: string, reason: string) {
    await this.transition(id, 'REJECTED', { reviewedById: adminId, reviewNote: reason });
    const campaign = await this.prisma.campaign.findUniqueOrThrow({
      where: { id },
      select: { userId: true, heldCents: true },
    });
    if (campaign.heldCents > 0) {
      await this.credits.release(campaign.userId, campaign.heldCents, { campaignId: id, note: 'campaign rejected' });
    }
    await this.notifications.push({
      userId: campaign.userId,
      type: 'CAMPAIGN_REJECTED',
      titleKey: 'notify.campaignRejected.title',
      bodyKey: 'notify.campaignRejected.body',
      params: { reason, refund: formatBrl(campaign.heldCents) },
      campaignId: id,
    });
    this.logger.log(`Campaign ${id} rejected by admin ${adminId}, ${formatBrl(campaign.heldCents)} released`);
    return this.reviewById(id);
  }

  private async transition(id: string, status: 'SCHEDULED' | 'REJECTED', data: { reviewedById: string; reviewNote: string | null }) {
    const moved = await this.prisma.campaign.updateMany({
      where: { id, status: 'REVIEW' },
      data: { status, reviewedAt: new Date(), ...data },
    });
    if (moved.count === 1) return;
    const exists = await this.prisma.campaign.findUnique({ where: { id }, select: { status: true } });
    if (!exists) throw new NotFoundException('Campanha não encontrada.');
    throw new BadRequestException('Essa campanha já saiu da análise.');
  }

  private async reviewById(id: string) {
    const campaign = await this.prisma.campaign.findUniqueOrThrow({ where: { id }, select: reviewSelect });
    return this.reviewView(campaign);
  }

  private reviewView(campaign: ReviewCampaign) {
    const { user, ...rest } = campaign;
    const { profile, trafficCreditCents, trafficHeldCents, ...account } = user;
    return {
      ...this.view(rest),
      budgetLabel: formatBrl(rest.budgetCents),
      heldLabel: formatBrl(rest.heldCents),
      user: {
        ...account,
        username: profile?.username ?? null,
        displayName: profile?.displayName ?? null,
        availableCents: trafficCreditCents,
        availableLabel: formatBrl(trafficCreditCents),
        heldCents: trafficHeldCents,
        heldLabel: formatBrl(trafficHeldCents),
      },
    };
  }

  private async editable(userId: string) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { userId, status: { in: EDITABLE } },
      orderBy: { updatedAt: 'desc' },
      select: campaignSelect,
    });
    if (campaign) return campaign;
    return this.prisma.campaign.create({
      data: { userId, budgetCents: 0, channels: { create: CHANNELS.map((channel) => ({ channel })) } },
      select: campaignSelect,
    });
  }

  private async byId(id: string) {
    const campaign = await this.prisma.campaign.findUniqueOrThrow({ where: { id }, select: campaignSelect });
    return this.view(campaign);
  }

  private parseDate(value: string | null | undefined, field: string): Date | null {
    if (!value) return null;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) throw new BadRequestException(`Data inválida em ${field}.`);
    return parsed;
  }

  private assertBriefing(campaign: BriefingFields): void {
    const city = campaign.city?.trim() ?? '';
    const region = campaign.region?.trim() ?? '';
    if (region.length === 0 && (city.length === 0 || campaign.radiusKm === null)) {
      throw new BadRequestException('Informe a cidade com o raio de alcance ou a região onde o anúncio vai rodar.');
    }
    if (!campaign.language || !AD_LANGUAGE_KEYS.includes(campaign.language as (typeof AD_LANGUAGE_KEYS)[number])) {
      throw new BadRequestException('Escolha o idioma do anúncio.');
    }
    if (campaign.ageMin === null || campaign.ageMax === null) {
      throw new BadRequestException('Defina a faixa etária do público.');
    }
    if (campaign.ageMin < AGE_MIN || campaign.ageMax > AGE_MAX || campaign.ageMin > campaign.ageMax) {
      throw new BadRequestException(`A faixa etária precisa ficar entre ${AGE_MIN} e ${AGE_MAX} anos.`);
    }
    if (!campaign.startsAt || !campaign.endsAt) {
      throw new BadRequestException('Escolha o período de veiculação da campanha.');
    }
    if (campaign.endsAt.getTime() <= campaign.startsAt.getTime()) {
      throw new BadRequestException('A data final precisa ser depois da data inicial.');
    }
    if ((campaign.adCopy?.trim() ?? '').length === 0 && !campaign.aiCopyAllowed) {
      throw new BadRequestException('Escreva o texto do anúncio ou autorize a LoopGate IA a escrever por você.');
    }
  }

  private readinessView(campaign: LaunchCandidate) {
    const missing = missingForLaunch(campaign, this.minimumCents);
    return {
      ready: missing.length === 0,
      missing,
      minimumCents: this.minimumCents,
      minimumLabel: formatBrl(this.minimumCents),
      authorizationRequired: AD_AUTHORIZATION_VERSION,
      authorizationTerm: AD_AUTHORIZATION_TERM,
      consents: authorizationConsents(campaign),
    };
  }

  private view<T extends ViewCandidate>(campaign: T) {
    const present = new Set(campaign.channels.map((channel) => channel.channel));
    const channels = [
      ...campaign.channels,
      ...CHANNELS.filter((channel) => !present.has(channel)).map((channel) => ({
        channel,
        active: false,
        objective: 'TRAFFIC' as const,
        interests: [] as string[],
        utm: true,
        utmCampaign: null,
        ga4Id: null,
        googleAdsId: null,
        metaPixelId: null,
        launchStatus: 'PENDING' as const,
        externalStatus: null,
        launchError: null,
        launchedAt: null,
        spentCents: 0,
        impressions: 0,
        reach: 0,
        clicks: 0,
        lastSyncedAt: null,
      })),
    ].sort((a, b) => CHANNELS.indexOf(a.channel) - CHANNELS.indexOf(b.channel));
    const missing = missingForLaunch(campaign, this.minimumCents);
    return {
      ...campaign,
      channels,
      minimumCents: this.minimumCents,
      minimumLabel: formatBrl(this.minimumCents),
      authorizationRequired: AD_AUTHORIZATION_VERSION,
      authorizationTerm: AD_AUTHORIZATION_TERM,
      authorized: authorizationAccepted(campaign),
      authorizationComplete: authorizationComplete(campaign),
      consents: authorizationConsents(campaign),
      missing,
      ready: missing.length === 0,
    };
  }
}
