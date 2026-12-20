import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { formatBrl } from '../billing/plans.js';
import { Prisma, type CreditEntryKind } from '../generated/prisma/client.js';

export interface LedgerMeta {
  orderId?: string;
  campaignId?: string;
  note?: string;
}

export interface CreditBalance {
  availableCents: number;
  heldCents: number;
  totalCents: number;
  availableLabel: string;
  heldLabel: string;
  totalLabel: string;
}

const HISTORY_LIMIT = 50;

@Injectable()
export class CreditsService {
  private readonly logger = new Logger(CreditsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async balance(userId: string): Promise<CreditBalance> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { trafficCreditCents: true, trafficHeldCents: true },
    });
    return this.view(user?.trafficCreditCents ?? 0, user?.trafficHeldCents ?? 0);
  }

  async statement(userId: string, limit = HISTORY_LIMIT) {
    const [balance, entries] = await Promise.all([
      this.balance(userId),
      this.prisma.creditEntry.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: Math.min(Math.max(limit, 1), HISTORY_LIMIT),
        select: {
          id: true,
          kind: true,
          amountCents: true,
          balanceAfter: true,
          heldAfter: true,
          campaignId: true,
          note: true,
          createdAt: true,
        },
      }),
    ]);
    return {
      ...balance,
      entries: entries.map((entry) => ({ ...entry, amountLabel: formatBrl(entry.amountCents) })),
    };
  }

  async earn(userId: string, kind: 'PURCHASE' | 'REFERRAL' | 'REFUND' | 'ADJUSTMENT', amountCents: number, meta: LedgerMeta = {}): Promise<CreditBalance> {
    if (amountCents <= 0) throw new BadRequestException('amountCents must be positive');
    const balance = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: { trafficCreditCents: { increment: amountCents } },
        select: { trafficCreditCents: true, trafficHeldCents: true },
      });
      await this.write(tx, userId, kind, amountCents, user, meta);
      return user;
    });
    this.logger.log(`${kind} of ${formatBrl(amountCents)} for user ${userId}, available ${formatBrl(balance.trafficCreditCents)}`);
    return this.view(balance.trafficCreditCents, balance.trafficHeldCents);
  }

  async hold(userId: string, amountCents: number, meta: LedgerMeta = {}): Promise<CreditBalance> {
    if (amountCents <= 0) throw new BadRequestException('amountCents must be positive');
    const balance = await this.prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({ where: { id: userId }, select: { trafficCreditCents: true } });
      if (!current || current.trafficCreditCents < amountCents) {
        throw new BadRequestException('Crédito de tráfego insuficiente.');
      }
      const user = await tx.user.update({
        where: { id: userId },
        data: { trafficCreditCents: { decrement: amountCents }, trafficHeldCents: { increment: amountCents } },
        select: { trafficCreditCents: true, trafficHeldCents: true },
      });
      await this.write(tx, userId, 'HOLD', -amountCents, user, meta);
      if (meta.campaignId) {
        await tx.campaign.update({ where: { id: meta.campaignId }, data: { heldCents: { increment: amountCents } } });
      }
      return user;
    });
    this.logger.log(`Held ${formatBrl(amountCents)} for user ${userId}, available ${formatBrl(balance.trafficCreditCents)}`);
    return this.view(balance.trafficCreditCents, balance.trafficHeldCents);
  }

  async release(userId: string, amountCents: number, meta: LedgerMeta = {}): Promise<CreditBalance> {
    if (amountCents <= 0) throw new BadRequestException('amountCents must be positive');
    const balance = await this.prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({ where: { id: userId }, select: { trafficHeldCents: true } });
      const amount = Math.min(amountCents, current?.trafficHeldCents ?? 0);
      if (amount <= 0) {
        const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { trafficCreditCents: true, trafficHeldCents: true } });
        return user;
      }
      const user = await tx.user.update({
        where: { id: userId },
        data: { trafficCreditCents: { increment: amount }, trafficHeldCents: { decrement: amount } },
        select: { trafficCreditCents: true, trafficHeldCents: true },
      });
      await this.write(tx, userId, 'RELEASE', amount, user, meta);
      if (meta.campaignId) {
        await tx.campaign.update({ where: { id: meta.campaignId }, data: { heldCents: { decrement: amount } } });
      }
      return user;
    });
    return this.view(balance.trafficCreditCents, balance.trafficHeldCents);
  }

  async spend(userId: string, amountCents: number, meta: LedgerMeta = {}): Promise<CreditBalance> {
    if (amountCents <= 0) throw new BadRequestException('amountCents must be positive');
    const balance = await this.prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({ where: { id: userId }, select: { trafficCreditCents: true, trafficHeldCents: true } });
      if (!current) throw new BadRequestException('Usuário não encontrado.');
      const fromHeld = Math.min(amountCents, current.trafficHeldCents);
      const fromAvailable = amountCents - fromHeld;
      if (fromAvailable > current.trafficCreditCents) {
        throw new BadRequestException('Crédito de tráfego insuficiente.');
      }
      const user = await tx.user.update({
        where: { id: userId },
        data: {
          trafficHeldCents: { decrement: fromHeld },
          ...(fromAvailable > 0 ? { trafficCreditCents: { decrement: fromAvailable } } : {}),
        },
        select: { trafficCreditCents: true, trafficHeldCents: true },
      });
      await this.write(tx, userId, 'SPEND', -amountCents, user, meta);
      if (meta.campaignId) {
        await tx.campaign.update({
          where: { id: meta.campaignId },
          data: { spentCents: { increment: amountCents }, ...(fromHeld > 0 ? { heldCents: { decrement: fromHeld } } : {}) },
        });
      }
      return user;
    });
    this.logger.log(`Spent ${formatBrl(amountCents)} for user ${userId}, available ${formatBrl(balance.trafficCreditCents)}`);
    return this.view(balance.trafficCreditCents, balance.trafficHeldCents);
  }

  private write(
    tx: Prisma.TransactionClient,
    userId: string,
    kind: CreditEntryKind,
    amountCents: number,
    balance: { trafficCreditCents: number; trafficHeldCents: number },
    meta: LedgerMeta,
  ) {
    return tx.creditEntry.create({
      data: {
        userId,
        kind,
        amountCents,
        balanceAfter: balance.trafficCreditCents,
        heldAfter: balance.trafficHeldCents,
        orderId: meta.orderId ?? null,
        campaignId: meta.campaignId ?? null,
        note: meta.note ?? null,
      },
      select: { id: true },
    });
  }

  private view(availableCents: number, heldCents: number): CreditBalance {
    return {
      availableCents,
      heldCents,
      totalCents: availableCents + heldCents,
      availableLabel: formatBrl(availableCents),
      heldLabel: formatBrl(heldCents),
      totalLabel: formatBrl(availableCents + heldCents),
    };
  }
}
