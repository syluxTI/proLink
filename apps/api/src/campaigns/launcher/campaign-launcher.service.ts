import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { CreditsService } from '../../credits/credits.service.js';
import { MetaService } from '../../meta/meta.service.js';
import { MetaNotConfiguredException } from '../../meta/meta.errors.js';
import { AdsService } from '../../ads/ads.service.js';
import { APP_ENV } from '../../config/config.module.js';
import type { AppEnv } from '../../config/env.js';
import { formatBrl } from '../../billing/plans.js';
import type { AdChannel, CampaignStatus, ChannelLaunchStatus } from '../../generated/prisma/enums.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { MetaTargetingResolver } from './meta-targeting.resolver.js';
import { CampaignCopyService, type CopyProfile } from './campaign-copy.service.js';
import {
  CHANNEL_PLATFORM,
  LaunchPreconditionError,
  MAX_LAUNCH_ERROR_CHARS,
  budgetShares,
  mediaBudgetCents,
  planGoogle,
  planMeta,
  type CampaignBriefing,
  type ChannelBriefing,
  type GeoTarget,
  type LaunchContext,
  type LaunchPlatform,
} from './launch.plan.js';

export const MAX_LAUNCH_ATTEMPTS = 8;
export const LAUNCH_RETRY_BASE_MS = 60_000;
export const LAUNCH_LEASE_MS = 600_000;
export const LAUNCH_SWEEP_LIMIT = 5;
export const STALE_LEASE_MS = 1_800_000;
export const CYCLE_INTERVAL_MS = 60_000;
export const BOOT_DELAY_MS = 15_000;

const LAUNCHABLE: CampaignStatus[] = ['SCHEDULED', 'RUNNING'];

const META_FORMAT = '9:16';
const GOOGLE_FORMAT = '16:9';

const CHANNEL_FORMAT: Record<AdChannel, string> = {
  GOOGLE_ADS: GOOGLE_FORMAT,
  YOUTUBE: GOOGLE_FORMAT,
  INSTAGRAM: META_FORMAT,
  FACEBOOK: META_FORMAT,
};

const channelSelect = {
  id: true,
  campaignId: true,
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
  attempts: true,
  externalAccountId: true,
  externalBudgetId: true,
  externalCampaignId: true,
  externalAdSetId: true,
  externalCreativeId: true,
  externalAdId: true,
  externalStatus: true,
  launchedAt: true,
  launchError: true,
  spentCents: true,
  impressions: true,
  reach: true,
  clicks: true,
  lastSyncedAt: true,
} as const;

const launchCampaignSelect = {
  id: true,
  userId: true,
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
  aiAdCopy: true,
  startsAt: true,
  endsAt: true,
  timezone: true,
  user: {
    select: {
      profile: {
        select: {
          username: true,
          displayName: true,
          headline: true,
          bio: true,
          tasteNotes: true,
          links: {
            where: { isActive: true },
            orderBy: { position: 'asc' },
            take: 8,
            select: { platform: true, label: true, handle: true },
          },
        },
      },
    },
  },
} as const;

export interface LaunchChannelRow {
  id: string;
  campaignId: string;
  channel: AdChannel;
  active: boolean;
  objective: ChannelBriefing['objective'];
  interests: string[];
  utm: boolean;
  utmCampaign: string | null;
  ga4Id: string | null;
  googleAdsId: string | null;
  metaPixelId: string | null;
  launchStatus: ChannelLaunchStatus;
  attempts: number;
  externalAccountId: string | null;
  externalBudgetId: string | null;
  externalCampaignId: string | null;
  externalAdSetId: string | null;
  externalCreativeId: string | null;
  externalAdId: string | null;
  externalStatus: string | null;
  launchedAt: Date | null;
  launchError: string | null;
  spentCents: number;
  impressions: number;
  reach: number;
  clicks: number;
  lastSyncedAt: Date | null;
}

export interface LaunchCampaignRow extends CampaignBriefing {
  userId: string;
  status: CampaignStatus;
  videoLinkId: string | null;
  heldCents: number;
  spentCents: number;
  aiAdCopy: string | null;
  user: { profile: CopyProfile | null };
}

export interface ChannelLaunchOutcome {
  channelId: string;
  channel: AdChannel;
  launched: boolean;
  retryable: boolean;
  error?: string;
}

export interface LaunchSweepReport {
  claimed: number;
  launched: number;
  failed: number;
  requeued: number;
}

export function launchRetryDelayMs(attempts: number): number {
  return LAUNCH_RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function launchRetryable(caught: unknown): boolean {
  if (caught instanceof LaunchPreconditionError) return false;
  if (caught instanceof MetaNotConfiguredException) return false;
  if (caught instanceof ForbiddenException) return false;
  if (caught instanceof HttpException) {
    const response = caught.getResponse();
    if (isRecord(response) && isRecord(response['googleAds'])) {
      const flag = (response['googleAds'] as Record<string, unknown>)['retryable'];
      if (typeof flag === 'boolean') return flag;
    }
    const status = caught.getStatus();
    return status === 429 || status >= 500;
  }
  return true;
}

@Injectable()
export class CampaignLauncherService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CampaignLauncherService.name);
  private timer: NodeJS.Timeout | null = null;
  private inflight: Promise<LaunchSweepReport> | null = null;
  private stopped = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly credits: CreditsService,
    private readonly meta: MetaService,
    private readonly ads: AdsService,
    private readonly targeting: MetaTargetingResolver,
    private readonly copy: CampaignCopyService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  onModuleInit(): void {
    this.rearm(BOOT_DELAY_MS);
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  async enqueueForCampaign(campaignId: string): Promise<number> {
    await this.prisma.campaignChannel.updateMany({
      where: { campaignId, active: false },
      data: { launchStatus: 'SKIPPED', launchError: null },
    });
    const queued = await this.prisma.campaignChannel.updateMany({
      where: { campaignId, active: true, launchStatus: { in: ['PENDING', 'FAILED', 'SKIPPED'] } },
      data: { launchStatus: 'QUEUED', attempts: 0, nextAttemptAt: new Date(), lockedAt: null, lockedBy: null, launchError: null },
    });
    this.logger.log(`Campanha ${campaignId}: ${queued.count} canal(is) na fila de lancamento`);
    return queued.count;
  }

  async dequeueForCampaign(campaignId: string): Promise<number> {
    const removed = await this.prisma.campaignChannel.updateMany({
      where: { campaignId, launchStatus: { in: ['QUEUED', 'LAUNCHING'] } },
      data: { launchStatus: 'PENDING', attempts: 0, lockedAt: null, lockedBy: null },
    });
    if (removed.count > 0) this.logger.log(`Campanha ${campaignId}: ${removed.count} canal(is) saiu(ram) da fila de lancamento`);
    return removed.count;
  }

  async sweepLaunchQueue(limit = LAUNCH_SWEEP_LIMIT): Promise<LaunchSweepReport> {
    const report: LaunchSweepReport = { claimed: 0, launched: 0, failed: 0, requeued: 0 };
    const now = new Date();
    const candidates = await this.prisma.campaignChannel.findMany({
      where: {
        launchStatus: 'QUEUED',
        active: true,
        nextAttemptAt: { lte: now },
        attempts: { lt: MAX_LAUNCH_ATTEMPTS },
        campaign: { status: { in: LAUNCHABLE } },
      },
      orderBy: { nextAttemptAt: 'asc' },
      take: limit,
      select: { id: true },
    });

    for (const candidate of candidates) {
      const leased = await this.lease(candidate.id, now);
      if (!leased) continue;
      report.claimed += 1;
      const outcome = await this.launchChannel(candidate.id);
      if (outcome.launched) report.launched += 1;
      else if (outcome.retryable) report.requeued += 1;
      else report.failed += 1;
    }
    return report;
  }

  async launchChannel(channelId: string): Promise<ChannelLaunchOutcome> {
    const channel = await this.channelById(channelId);
    if (!channel) throw new NotFoundException('Canal de campanha não encontrado.');
    const campaign = await this.campaignById(channel.campaignId);
    if (!campaign) throw new NotFoundException('Campanha não encontrada.');

    try {
      const platform = CHANNEL_PLATFORM[channel.channel];
      const context = await this.contextFor(campaign, channel, platform);
      if (platform === 'meta') await this.runMetaChain(campaign, channel, context);
      else await this.runGoogleChain(campaign, channel, context);
      await this.markLive(channel);
      await this.promoteCampaign(campaign);
      return { channelId, channel: channel.channel, launched: true, retryable: false };
    } catch (caught) {
      const message = (caught as Error).message || String(caught);
      const retryable = launchRetryable(caught);
      await this.recordFailure(channel, campaign, message, retryable);
      return { channelId, channel: channel.channel, launched: false, retryable, error: message };
    }
  }

  async pause(campaignId: string, reason: 'advertiser' | 'system', userId?: string): Promise<boolean> {
    const campaign = await this.ownedCampaign(campaignId, userId);
    const moved = await this.moveCampaign(campaignId, ['RUNNING', 'SCHEDULED'], 'PAUSED');
    if (!moved) return false;
    await this.applyToLiveChannels(campaignId, 'pause');
    await this.notifications.push({
      userId: campaign.userId,
      type: 'CAMPAIGN_PAUSED',
      titleKey: 'notify.campaignPaused.title',
      bodyKey: `notify.campaignPaused.${reason}`,
      params: {},
      campaignId,
    });
    this.logger.log(`Campanha ${campaignId} pausada: ${reason}`);
    return true;
  }

  async resume(campaignId: string, userId?: string): Promise<boolean> {
    const campaign = await this.ownedCampaign(campaignId, userId);
    if (campaign.heldCents <= 0) {
      throw new BadRequestException('Não há crédito reservado para continuar essa campanha.');
    }
    const moved = await this.moveCampaign(campaignId, ['PAUSED'], 'RUNNING');
    if (!moved) return false;
    await this.applyToLiveChannels(campaignId, 'resume');
    this.logger.log(`Campanha ${campaignId} retomada`);
    return true;
  }

  async finish(campaignId: string, reason: 'period' | 'budget'): Promise<boolean> {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { id: true, userId: true, heldCents: true, spentCents: true, status: true },
    });
    if (!campaign) return false;
    const moved = await this.moveCampaign(campaignId, ['RUNNING', 'PAUSED', 'SCHEDULED'], 'FINISHED');
    if (!moved) return false;
    await this.applyToLiveChannels(campaignId, 'pause');
    await this.prisma.campaignChannel.updateMany({
      where: { campaignId, launchStatus: { in: ['LIVE', 'PAUSED', 'QUEUED', 'LAUNCHING'] } },
      data: { launchStatus: 'PAUSED', lockedAt: null, lockedBy: null },
    });
    if (campaign.heldCents > 0) {
      await this.credits.release(campaign.userId, campaign.heldCents, { campaignId, note: `campaign finished (${reason})` });
    }
    await this.notifications.push({
      userId: campaign.userId,
      type: 'CAMPAIGN_FINISHED',
      titleKey: 'notify.campaignFinished.title',
      bodyKey: `notify.campaignFinished.${reason}`,
      params: { spent: formatBrl(campaign.spentCents), refund: formatBrl(campaign.heldCents) },
      campaignId,
    });
    this.logger.log(`Campanha ${campaignId} encerrada por ${reason}, ${formatBrl(campaign.heldCents)} devolvido`);
    return true;
  }

  async sweepLifecycle(now = new Date()): Promise<number> {
    const expired = await this.prisma.campaign.findMany({
      where: { status: { in: ['RUNNING', 'PAUSED'] }, endsAt: { lt: now } },
      select: { id: true },
      take: LAUNCH_SWEEP_LIMIT,
    });
    let finished = 0;
    for (const campaign of expired) {
      if (await this.finish(campaign.id, 'period')) finished += 1;
    }
    return finished;
  }

  async reap(now = new Date()): Promise<number> {
    const threshold = new Date(now.getTime() - STALE_LEASE_MS);
    const stale = await this.prisma.campaignChannel.updateMany({
      where: { launchStatus: 'LAUNCHING', lockedAt: { lt: threshold } },
      data: { launchStatus: 'QUEUED', nextAttemptAt: now, lockedAt: null, lockedBy: null },
    });
    if (stale.count > 0) this.logger.warn(`${stale.count} lancamento(s) travado(s) voltaram para a fila`);
    return stale.count;
  }

  private async lease(channelId: string, now: Date): Promise<boolean> {
    const leased = await this.prisma.campaignChannel.updateMany({
      where: { id: channelId, launchStatus: 'QUEUED', nextAttemptAt: { lte: now } },
      data: {
        launchStatus: 'LAUNCHING',
        attempts: { increment: 1 },
        nextAttemptAt: new Date(now.getTime() + LAUNCH_LEASE_MS),
        lockedAt: now,
        lockedBy: `${process.pid}`,
      },
    });
    return leased.count === 1;
  }

  private async contextFor(campaign: LaunchCampaignRow, channel: LaunchChannelRow, platform: LaunchPlatform): Promise<LaunchContext> {
    const siblings = await this.prisma.campaignChannel.findMany({
      where: { campaignId: campaign.id, active: true },
      orderBy: { channel: 'asc' },
      select: { id: true },
    });
    const index = Math.max(0, siblings.findIndex((row) => row.id === channel.id));
    const mediaCents = mediaBudgetCents(campaign.budgetCents, this.env.trafficMediaSharePercent);
    const shares = budgetShares(mediaCents, Math.max(1, siblings.length));
    const budgetCents = shares[Math.min(index, shares.length - 1)] ?? 0;

    const briefing: ChannelBriefing = {
      channel: channel.channel,
      objective: channel.objective,
      interests: channel.interests,
      utm: channel.utm,
      utmCampaign: channel.utmCampaign,
      ga4Id: channel.ga4Id,
      googleAdsId: channel.googleAdsId,
      metaPixelId: channel.metaPixelId,
    };

    const context: LaunchContext = {
      campaign,
      channel: briefing,
      destinationUrl: this.destinationFor(campaign),
      budgetCents,
      geo: { cityKeys: [], regionKeys: [], countries: [], radiusKm: campaign.radiusKm, resolved: false },
    };

    if (platform === 'google') {
      this.assertGoogleReady();
      const account = await this.ads.account();
      if (account.status !== null && account.status !== 'ENABLED') {
        throw new LaunchPreconditionError(
          `A conta ${account.customerId} do Google Ads está em ${account.status}: conclua o faturamento antes de veicular.`,
        );
      }
      context.accountId = account.customerId;
      return context;
    }

    context.adCopy = await this.copy.ensure(campaign, { channel: channel.channel, objective: channel.objective });
    this.assertMetaReady();
    const metaAccount = await this.meta.assertAccountUsable();
    context.accountId = metaAccount.id;
    context.metaVideoId = await this.metaVideoFor(campaign, channel.channel);
    context.geo = await this.resolveGeo(campaign);
    context.interestIds = await this.targeting.resolveInterests(channel.interests);
    return context;
  }

  private async resolveGeo(campaign: LaunchCampaignRow): Promise<GeoTarget> {
    return this.targeting.resolveGeo({
      city: campaign.city,
      region: campaign.region,
      radiusKm: campaign.radiusKm,
      language: campaign.language,
    });
  }

  private assertMetaReady(): void {
    const readiness = this.meta.status();
    if (readiness.ready) return;
    throw new LaunchPreconditionError(
      `A Meta ainda não está habilitada para veicular: falta ${readiness.missing.join(', ')}. ${readiness.blockedBy ?? ''}`.trim(),
    );
  }

  private assertGoogleReady(): void {
    const status = this.ads.status();
    if (!status.credentialsConfigured) {
      throw new LaunchPreconditionError(
        'O Google Ads não está habilitado: faltam as credenciais OAuth (GOOGLE_ADS_OAUTH_CLIENT_ID, GOOGLE_ADS_OAUTH_CLIENT_SECRET, GOOGLE_ADS_REFRESH_TOKEN).',
      );
    }
    if (!status.operationalAccountConfigured) {
      throw new LaunchPreconditionError('O Google Ads não está habilitado: falta GOOGLE_ADS_CUSTOMER_ID, a conta que vai operar a campanha.');
    }
  }

  private async metaVideoFor(campaign: LaunchCampaignRow, channel: AdChannel): Promise<string> {
    if (!campaign.videoLinkId) {
      throw new LaunchPreconditionError('A campanha não tem link de vídeo escolhido; sem criativo não existe anúncio.');
    }
    const renders = await this.prisma.creativeRender.findMany({
      where: { linkId: campaign.videoLinkId, status: 'READY', metaVideoId: { not: null } },
      orderBy: { updatedAt: 'desc' },
      select: { format: true, metaVideoId: true },
    });
    const preferred = CHANNEL_FORMAT[channel];
    const picked = renders.find((render) => render.format === preferred) ?? renders[0];
    const videoId = picked?.metaVideoId ?? null;
    if (!videoId) {
      throw new Error('O criativo ainda não terminou de subir para a Meta; o lançamento espera o vídeo ficar pronto.');
    }
    const status = await this.meta.videoStatus(videoId);
    if (status.failed) {
      throw new LaunchPreconditionError(`A Meta rejeitou o vídeo ${videoId}: ${status.errors.join('; ') || 'sem detalhes'}`);
    }
    if (!status.ready) {
      throw new Error(`O vídeo ${videoId} ainda está em ${status.phase ?? 'processamento'} na Meta; o anúncio só pode ser criado quando ele ficar ready.`);
    }
    return videoId;
  }

  private destinationFor(campaign: LaunchCampaignRow): string {
    const username = campaign.user.profile?.username;
    if (!username) {
      throw new LaunchPreconditionError('O anunciante não tem perfil publicado; o anúncio ficaria sem destino.');
    }
    return `${this.env.publicUrl}/${username}`;
  }

  private async runMetaChain(campaign: LaunchCampaignRow, channel: LaunchChannelRow, context: LaunchContext): Promise<void> {
    const plan = planMeta(context);

    const campaignId =
      channel.externalCampaignId ??
      (await this.claimed(channel.id, 'externalCampaignId', await this.step('campanha', () => this.meta.createCampaign(plan.campaign)), {
        externalAccountId: context.accountId ?? null,
      }));

    const adSetId =
      channel.externalAdSetId ??
      (await this.claimed(
        channel.id,
        'externalAdSetId',
        await this.step('conjunto de anúncios', () => this.meta.createAdSet({ ...plan.adSet, campaignId })),
      ));

    const creativeId =
      channel.externalCreativeId ??
      (await this.claimed(
        channel.id,
        'externalCreativeId',
        await this.step('criativo', () => this.meta.createVideoCreative({ ...plan.creative, videoId: plan.videoId })),
      ));

    const adId =
      channel.externalAdId ??
      (await this.claimed(
        channel.id,
        'externalAdId',
        await this.step('anúncio', () => this.meta.createAd({ ...plan.ad, adSetId, creativeId })),
      ));

    await this.step('ativação da campanha', () => this.meta.resume(campaignId));
    await this.step('ativação do conjunto', () => this.meta.resume(adSetId));
    await this.step('ativação do anúncio', () => this.meta.resume(adId));
    const status = await this.meta.entityStatus(adId);
    await this.persist(channel.id, { externalStatus: status.effectiveStatus ?? status.status ?? 'ACTIVE' });
    this.logger.log(`Campanha ${campaign.id} canal ${channel.channel}: anúncio ${adId} criado e ativado na Meta`);
  }

  private async runGoogleChain(campaign: LaunchCampaignRow, channel: LaunchChannelRow, context: LaunchContext): Promise<void> {
    const plan = planGoogle(context);
    let campaignId = channel.externalCampaignId;
    let customerId = channel.externalAccountId ?? context.accountId ?? undefined;

    if (!campaignId) {
      const created = await this.step('campanha', () =>
        this.ads.createCampaign({
          name: plan.name,
          dailyBudgetCents: plan.dailyBudgetCents,
          advertisingChannelType: plan.advertisingChannelType,
          biddingStrategy: plan.biddingStrategy,
          startDate: plan.startDate,
          endDate: plan.endDate,
          startPaused: true,
        }),
      );
      campaignId = created.campaignId;
      customerId = created.customerId;
      await this.persist(channel.id, {
        externalCampaignId: campaignId,
        externalAccountId: customerId,
        externalBudgetId: created.budgetResourceName,
        externalStatus: created.status,
      });
    }

    const target = campaignId;
    const account = customerId;
    const resumed = await this.step('ativação da campanha', () => this.ads.resumeCampaign(target, account));
    await this.persist(channel.id, { externalStatus: resumed.status ?? 'ENABLED' });
    this.logger.log(`Campanha ${campaign.id} canal ${channel.channel}: campanha ${campaignId} criada e ativada no Google Ads`);
  }

  private async step<T>(label: string, run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (caught) {
      const message = (caught as Error).message || String(caught);
      if (caught instanceof LaunchPreconditionError) throw caught;
      if (launchRetryable(caught)) throw new Error(`${label}: ${message}`);
      throw new LaunchPreconditionError(`${label}: ${message}`);
    }
  }

  private persist(channelId: string, data: Prisma.CampaignChannelUpdateInput): Promise<unknown> {
    return this.prisma.campaignChannel.update({ where: { id: channelId }, data });
  }

  private async claimed(
    channelId: string,
    field: 'externalCampaignId' | 'externalAdSetId' | 'externalCreativeId' | 'externalAdId',
    created: { id: string },
    extra: Prisma.CampaignChannelUpdateInput = {},
  ): Promise<string> {
    await this.persist(channelId, { ...extra, [field]: created.id });
    return created.id;
  }

  private async markLive(channel: LaunchChannelRow): Promise<void> {
    await this.prisma.campaignChannel.updateMany({
      where: { id: channel.id, launchStatus: 'LAUNCHING' },
      data: {
        launchStatus: 'LIVE',
        launchedAt: channel.launchedAt ?? new Date(),
        launchError: null,
        attempts: 0,
        nextAttemptAt: new Date(),
        lockedAt: null,
        lockedBy: null,
      },
    });
  }

  private async promoteCampaign(campaign: LaunchCampaignRow): Promise<void> {
    const promoted = await this.moveCampaign(campaign.id, ['SCHEDULED'], 'RUNNING', { launchedAt: new Date() });
    if (!promoted) return;
    await this.notifications.push({
      userId: campaign.userId,
      type: 'CAMPAIGN_LIVE',
      titleKey: 'notify.campaignLive.title',
      bodyKey: 'notify.campaignLive.body',
      params: { budget: formatBrl(campaign.budgetCents) },
      campaignId: campaign.id,
    });
    this.logger.log(`Campanha ${campaign.id} entrou no ar`);
  }

  private async recordFailure(
    channel: LaunchChannelRow,
    campaign: LaunchCampaignRow,
    message: string,
    retryable: boolean,
  ): Promise<void> {
    const attempts = channel.attempts + 1;
    const exhausted = !retryable || attempts >= MAX_LAUNCH_ATTEMPTS;
    const error = message.slice(0, MAX_LAUNCH_ERROR_CHARS);
    if (!exhausted) {
      const nextAttemptAt = new Date(Date.now() + launchRetryDelayMs(attempts));
      await this.prisma.campaignChannel.updateMany({
        where: { id: channel.id, launchStatus: 'LAUNCHING' },
        data: { launchStatus: 'QUEUED', nextAttemptAt, launchError: error, lockedAt: null, lockedBy: null },
      });
      this.logger.warn(
        `Lancamento do canal ${channel.channel} da campanha ${campaign.id} falhou na tentativa ${attempts}/${MAX_LAUNCH_ATTEMPTS}, nova tentativa em ${nextAttemptAt.toISOString()}: ${error}`,
      );
      return;
    }
    await this.prisma.campaignChannel.updateMany({
      where: { id: channel.id, launchStatus: 'LAUNCHING' },
      data: { launchStatus: 'FAILED', launchError: error, lockedAt: null, lockedBy: null },
    });
    await this.notifications.push({
      userId: campaign.userId,
      type: 'CAMPAIGN_LAUNCH_FAILED',
      titleKey: 'notify.campaignLaunchFailed.title',
      bodyKey: 'notify.campaignLaunchFailed.body',
      params: { channel: channel.channel, reason: error.slice(0, 300), held: formatBrl(campaign.heldCents) },
      campaignId: campaign.id,
    });
    this.logger.error(`Lancamento do canal ${channel.channel} da campanha ${campaign.id} desistiu: ${error}`);
  }

  private async applyToLiveChannels(campaignId: string, action: 'pause' | 'resume'): Promise<void> {
    const channels = await this.prisma.campaignChannel.findMany({
      where: { campaignId, launchStatus: { in: ['LIVE', 'PAUSED'] } },
      select: { id: true, channel: true, externalCampaignId: true, externalAccountId: true },
    });
    for (const channel of channels) {
      if (!channel.externalCampaignId) continue;
      try {
        if (CHANNEL_PLATFORM[channel.channel] === 'meta') {
          if (action === 'pause') await this.meta.pause(channel.externalCampaignId);
          else await this.meta.resume(channel.externalCampaignId);
        } else if (action === 'pause') {
          await this.ads.pauseCampaign(channel.externalCampaignId, channel.externalAccountId ?? undefined);
        } else {
          await this.ads.resumeCampaign(channel.externalCampaignId, channel.externalAccountId ?? undefined);
        }
        await this.prisma.campaignChannel.update({
          where: { id: channel.id },
          data: { launchStatus: action === 'pause' ? 'PAUSED' : 'LIVE', externalStatus: action === 'pause' ? 'PAUSED' : 'ACTIVE' },
        });
      } catch (error) {
        this.logger.error(
          `Nao foi possivel ${action === 'pause' ? 'pausar' : 'retomar'} o canal ${channel.channel} da campanha ${campaignId}: ${(error as Error).message}`,
        );
      }
    }
  }

  private async moveCampaign(id: string, from: CampaignStatus[], to: CampaignStatus, data: Record<string, unknown> = {}): Promise<boolean> {
    const moved = await this.prisma.campaign.updateMany({ where: { id, status: { in: from } }, data: { status: to, ...data } });
    return moved.count === 1;
  }

  private async ownedCampaign(campaignId: string, userId?: string): Promise<{ userId: string; heldCents: number }> {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, ...(userId ? { userId } : {}) },
      select: { userId: true, heldCents: true },
    });
    if (!campaign) throw new NotFoundException('Campanha não encontrada.');
    return campaign;
  }

  private async channelById(channelId: string): Promise<LaunchChannelRow | null> {
    const row = await this.prisma.campaignChannel.findUnique({ where: { id: channelId }, select: channelSelect });
    return (row as LaunchChannelRow | null) ?? null;
  }

  private async campaignById(campaignId: string): Promise<LaunchCampaignRow | null> {
    const row = await this.prisma.campaign.findUnique({ where: { id: campaignId }, select: launchCampaignSelect });
    return (row as LaunchCampaignRow | null) ?? null;
  }

  async cycle(): Promise<LaunchSweepReport> {
    await this.reap();
    const report = await this.sweepLaunchQueue();
    await this.sweepLifecycle();
    return report;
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
      const run = this.cycle().finally(() => {
        this.inflight = null;
      });
      this.inflight = run;
      await run;
    } catch (error) {
      this.logger.warn(`Ciclo de lancamento falhou: ${(error as Error).message}`);
    } finally {
      this.rearm(CYCLE_INTERVAL_MS);
    }
  }
}
