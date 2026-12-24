import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CreditsService } from '../../credits/credits.service.js';
import { MetaService } from '../../meta/meta.service.js';
import { AdsService } from '../../ads/ads.service.js';
import { formatBrl } from '../../billing/plans.js';
import type { AdChannel } from '../../generated/prisma/enums.js';
import { CampaignLauncherService } from './campaign-launcher.service.js';
import { CHANNEL_PLATFORM } from './launch.plan.js';
import { normalizeTimezone, zonedDate } from './timezone.js';

export const SYNC_INTERVAL_MS = 900_000;
export const SYNC_SWEEP_LIMIT = 10;
export const SYNC_ERROR_CHARS = 500;
export const SYNC_BOOT_DELAY_MS = 45_000;
export const SYNC_TICK_MS = 300_000;

export interface ChannelMetrics {
  impressions: number;
  reach: number;
  clicks: number;
  spentCents: number;
  externalStatus: string | null;
}

export interface ChannelSyncResult {
  channel: AdChannel;
  reportedCents: number;
  knownCents: number;
  deltaCents: number;
  debitedCents: number;
  skipped: boolean;
  error?: string;
}

export interface CampaignSyncResult {
  campaignId: string;
  channels: ChannelSyncResult[];
  debitedCents: number;
  exhausted: boolean;
  finished: boolean;
}

export interface SpendSweepReport {
  campaigns: number;
  debitedCents: number;
  finished: number;
}

interface SyncChannelRow {
  id: string;
  channel: AdChannel;
  externalCampaignId: string | null;
  externalAccountId: string | null;
  spentCents: number;
}

interface SyncCampaignRow {
  id: string;
  userId: string;
  budgetCents: number;
  heldCents: number;
  spentCents: number;
  startsAt: Date | null;
  endsAt: Date | null;
  timezone: string | null;
  channels: SyncChannelRow[];
}

@Injectable()
export class CampaignSpendSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CampaignSpendSyncService.name);
  private timer: NodeJS.Timeout | null = null;
  private inflight: Promise<SpendSweepReport> | null = null;
  private stopped = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly credits: CreditsService,
    private readonly meta: MetaService,
    private readonly ads: AdsService,
    private readonly launcher: CampaignLauncherService,
  ) {}

  onModuleInit(): void {
    this.rearm(SYNC_BOOT_DELAY_MS);
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private rearm(delayMs: number): void {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.tick(), delayMs);
    this.timer.unref();
  }

  private async tick(): Promise<void> {
    try {
      if (this.inflight) {
        await this.inflight;
        return;
      }
      const run = this.sweep().finally(() => {
        this.inflight = null;
      });
      this.inflight = run;
      await run;
    } catch (error) {
      this.logger.warn(`Varredura de gasto falhou: ${(error as Error).message}`);
    } finally {
      this.rearm(SYNC_TICK_MS);
    }
  }

  async sweep(now = new Date(), limit = SYNC_SWEEP_LIMIT): Promise<SpendSweepReport> {
    const due = new Date(now.getTime() - SYNC_INTERVAL_MS);
    const campaigns = await this.prisma.campaign.findMany({
      where: {
        status: { in: ['RUNNING', 'PAUSED'] },
        OR: [{ lastSyncedAt: null }, { lastSyncedAt: { lte: due } }],
        channels: { some: { launchStatus: { in: ['LIVE', 'PAUSED'] }, externalCampaignId: { not: null } } },
      },
      orderBy: { lastSyncedAt: 'asc' },
      take: limit,
      select: { id: true },
    });

    const report: SpendSweepReport = { campaigns: 0, debitedCents: 0, finished: 0 };
    for (const campaign of campaigns) {
      try {
        const result = await this.syncCampaign(campaign.id, now);
        report.campaigns += 1;
        report.debitedCents += result.debitedCents;
        if (result.finished) report.finished += 1;
      } catch (error) {
        this.logger.warn(`Sincronizacao da campanha ${campaign.id} falhou: ${(error as Error).message}`);
      }
    }
    if (report.campaigns > 0) {
      this.logger.log(
        `Sincronizacao: ${report.campaigns} campanha(s), ${formatBrl(report.debitedCents)} debitado(s), ${report.finished} encerrada(s)`,
      );
    }
    return report;
  }

  async syncCampaign(campaignId: string, now = new Date()): Promise<CampaignSyncResult> {
    const campaign = await this.load(campaignId);
    const results: ChannelSyncResult[] = [];
    let debitedCents = 0;

    for (const channel of campaign.channels) {
      if (!channel.externalCampaignId) continue;
      try {
        const metrics = await this.metricsFor(campaign, channel, now);
        const result = await this.applySpend(campaign, channel, metrics, now);
        results.push(result);
        debitedCents += result.debitedCents;
      } catch (error) {
        const message = (error as Error).message.slice(0, SYNC_ERROR_CHARS);
        results.push({
          channel: channel.channel,
          reportedCents: channel.spentCents,
          knownCents: channel.spentCents,
          deltaCents: 0,
          debitedCents: 0,
          skipped: true,
          error: message,
        });
        this.logger.warn(`Insights do canal ${channel.channel} da campanha ${campaignId} falharam: ${message}`);
      }
    }

    await this.prisma.campaign.update({ where: { id: campaignId }, data: { lastSyncedAt: now } });

    const current = await this.prisma.campaign.findUniqueOrThrow({
      where: { id: campaignId },
      select: { spentCents: true, budgetCents: true, heldCents: true, status: true },
    });
    const exhausted = current.spentCents >= current.budgetCents || current.heldCents <= 0;
    let finished = false;
    if (exhausted && (current.status === 'RUNNING' || current.status === 'PAUSED')) {
      finished = await this.launcher.finish(campaignId, 'budget');
      if (finished) {
        this.logger.log(
          `Campanha ${campaignId} encerrada sozinha: gasto ${formatBrl(current.spentCents)} alcancou o reservado ${formatBrl(current.budgetCents)}`,
        );
      }
    }

    return { campaignId, channels: results, debitedCents, exhausted, finished };
  }

  private async applySpend(
    campaign: SyncCampaignRow,
    channel: SyncChannelRow,
    metrics: ChannelMetrics,
    now: Date,
  ): Promise<ChannelSyncResult> {
    const knownCents = channel.spentCents;
    const reportedCents = Math.max(knownCents, metrics.spentCents);
    const deltaCents = reportedCents - knownCents;
    const stats = {
      impressions: metrics.impressions,
      reach: metrics.reach,
      clicks: metrics.clicks,
      lastSyncedAt: now,
      ...(metrics.externalStatus ? { externalStatus: metrics.externalStatus } : {}),
    };

    if (deltaCents <= 0) {
      await this.prisma.campaignChannel.update({ where: { id: channel.id }, data: stats });
      return { channel: channel.channel, reportedCents, knownCents, deltaCents: 0, debitedCents: 0, skipped: false };
    }

    const claimed = await this.prisma.campaignChannel.updateMany({
      where: { id: channel.id, spentCents: knownCents },
      data: { ...stats, spentCents: reportedCents },
    });
    if (claimed.count === 0) {
      this.logger.warn(
        `Delta de ${formatBrl(deltaCents)} do canal ${channel.channel} ja foi debitado por outra varredura; nada a fazer`,
      );
      return { channel: channel.channel, reportedCents, knownCents, deltaCents, debitedCents: 0, skipped: true };
    }

    const balance = await this.credits.balance(campaign.userId);
    const affordable = Math.min(deltaCents, balance.availableCents + balance.heldCents);
    if (affordable <= 0) {
      this.logger.error(
        `Canal ${channel.channel} da campanha ${campaign.id} gastou ${formatBrl(deltaCents)} alem do credito disponivel; o gasto foi registrado mas nao houve o que debitar`,
      );
      return { channel: channel.channel, reportedCents, knownCents, deltaCents, debitedCents: 0, skipped: false };
    }

    try {
      await this.credits.spend(campaign.userId, affordable, {
        campaignId: campaign.id,
        note: `spend sync ${channel.channel} acumulado ${reportedCents}`,
      });
    } catch (error) {
      await this.prisma.campaignChannel.updateMany({
        where: { id: channel.id, spentCents: reportedCents },
        data: { spentCents: knownCents },
      });
      throw error;
    }

    if (affordable < deltaCents) {
      this.logger.error(
        `Canal ${channel.channel} da campanha ${campaign.id} gastou ${formatBrl(deltaCents)} mas so havia ${formatBrl(affordable)} de credito; a diferenca ficou sem lastro`,
      );
    }
    return { channel: channel.channel, reportedCents, knownCents, deltaCents, debitedCents: affordable, skipped: false };
  }

  private async metricsFor(campaign: SyncCampaignRow, channel: SyncChannelRow, now: Date): Promise<ChannelMetrics> {
    const externalId = channel.externalCampaignId as string;
    const timezone = normalizeTimezone(campaign.timezone);
    const since = zonedDate(campaign.startsAt ?? now, timezone);
    const until = zonedDate(now, timezone);
    const range = since > until ? { since: until, until } : { since, until };

    if (CHANNEL_PLATFORM[channel.channel] === 'meta') {
      const report = await this.meta.campaignInsights(externalId, range);
      return {
        impressions: report.totals.impressions,
        reach: report.totals.reach,
        clicks: report.totals.clicks,
        spentCents: report.totals.spendCents,
        externalStatus: null,
      };
    }

    const report = await this.ads.metrics({
      campaignId: externalId,
      customerId: channel.externalAccountId ?? undefined,
      startDate: range.since,
      endDate: range.until,
      granularity: 'TOTAL',
    });
    return {
      impressions: report.totals.impressions,
      reach: report.totals.reach ?? 0,
      clicks: report.totals.clicks,
      spentCents: report.totals.costCents,
      externalStatus: report.rows[0]?.status ?? null,
    };
  }

  private async load(campaignId: string): Promise<SyncCampaignRow> {
    const campaign = await this.prisma.campaign.findUniqueOrThrow({
      where: { id: campaignId },
      select: {
        id: true,
        userId: true,
        budgetCents: true,
        heldCents: true,
        spentCents: true,
        startsAt: true,
        endsAt: true,
        timezone: true,
        channels: {
          where: { launchStatus: { in: ['LIVE', 'PAUSED'] }, externalCampaignId: { not: null } },
          orderBy: { channel: 'asc' },
          select: { id: true, channel: true, externalCampaignId: true, externalAccountId: true, spentCents: true },
        },
      },
    });
    return campaign as SyncCampaignRow;
  }
}
