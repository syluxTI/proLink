import { HttpException, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PublishService, type PublishResult } from '../publish/publish.service.js';
import { PublishException, type PublishPlatform } from '../publish/publish.errors.js';
import { buildMediaKey } from '../storage/storage.keys.js';
import { StorageService } from '../storage/storage.types.js';
import {
  TrailerScriptSchema,
  normalizeStoredTrailer,
  trailerDurationOptionsFor,
  trailerTotalMs,
  type TrailerScript,
} from '../trailers/trailer.schema.js';
import type { AdChannel } from '../generated/prisma/enums.js';
import type { CreativeRender, Prisma } from '../generated/prisma/client.js';
import { scriptHash, type RenderFormat } from './render.hash.js';

export const MAX_RENDER_ATTEMPTS = 3;
export const RETRY_BASE_MS = 30_000;
export const STALE_LOCK_MS = 600_000;
export const REAP_INTERVAL_MS = 60_000;
export const MAX_PUBLISH_ATTEMPTS = 6;
export const PUBLISH_RETRY_BASE_MS = 60_000;
export const PUBLISH_SWEEP_LIMIT = 5;
export const PUBLISH_LEASE_MS = 900_000;
export const PUBLISH_ERROR_CHARS = 1000;
const BOOT_DELAY_MS = 5_000;
const STALE_LOCK_ERROR = 'render worker stopped responding';

const CHANNEL_FORMATS: Record<AdChannel, RenderFormat> = {
  GOOGLE_ADS: '16:9',
  YOUTUBE: '16:9',
  INSTAGRAM: '9:16',
  FACEBOOK: '9:16',
};

const FALLBACK_FORMAT: RenderFormat = '16:9';

export interface RenderResult {
  filePath: string;
  bytes: number;
  durationMs: number;
  width: number;
  height: number;
  youtubeVideoId?: string | null;
  metaVideoId?: string | null;
}

export interface ReapReport {
  requeued: number;
  failed: number;
}

export interface PublishFailure {
  platform: PublishPlatform;
  message: string;
  retryable: boolean;
}

export interface PublishOutcome {
  renderId: string;
  published: PublishPlatform[];
  reused: PublishPlatform[];
  skipped: PublishPlatform[];
  failed: PublishFailure[];
}

export interface PublishSweepReport {
  claimed: number;
  published: number;
  failed: number;
}

export function retryDelayMs(attempts: number): number {
  return RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1);
}

export function publishRetryDelayMs(attempts: number): number {
  return PUBLISH_RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1);
}

export function publishRetryable(caught: unknown): boolean {
  if (caught instanceof PublishException) return caught.retryable;
  if (caught instanceof HttpException) {
    const status = caught.getStatus();
    return status === 429 || status >= 500;
  }
  return true;
}

@Injectable()
export class RendersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RendersService.name);
  private timer: NodeJS.Timeout | null = null;
  private inflight: Promise<ReapReport> | null = null;
  private stopped = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly publish: PublishService,
    private readonly storage: StorageService,
  ) {}

  onModuleInit(): void {
    this.rearm(BOOT_DELAY_MS);
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  async enqueue(
    linkId: string,
    script: TrailerScript,
    format: RenderFormat,
    targetDurationMs: number,
  ): Promise<CreativeRender> {
    const hash = scriptHash(script);
    const row = await this.prisma.creativeRender.upsert({
      where: {
        linkId_scriptHash_format_targetDurationMs: { linkId, scriptHash: hash, format, targetDurationMs },
      },
      create: { linkId, scriptHash: hash, format, targetDurationMs },
      update: {},
    });
    if (row.status !== 'FAILED') return row;
    return this.prisma.creativeRender.update({
      where: { id: row.id },
      data: { status: 'QUEUED', attempts: 0, nextAttemptAt: new Date(), lockedAt: null, lockedBy: null, error: null },
    });
  }

  async enqueueForCampaign(campaignId: string): Promise<CreativeRender[]> {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { videoLinkId: true, channels: { select: { channel: true, active: true } } },
    });
    if (!campaign?.videoLinkId) {
      this.logger.warn(`Campaign ${campaignId} has no video link; nothing to render`);
      return [];
    }
    const trailer = await this.prisma.linkTrailer.findUnique({
      where: { linkId: campaign.videoLinkId },
      select: { script: true },
    });
    const parsed = TrailerScriptSchema.safeParse(trailer?.script);
    if (!parsed.success) {
      this.logger.warn(`Link ${campaign.videoLinkId} has no usable trailer script; nothing to render`);
      return [];
    }
    const script = await this.normalizeStoredScript(campaign.videoLinkId, parsed.data);
    const targetDurationMs = trailerTotalMs(script);
    const formats = this.formatsFor(campaign.channels);
    const rows: CreativeRender[] = [];
    for (const format of formats) {
      rows.push(await this.enqueue(campaign.videoLinkId, script, format, targetDurationMs));
    }
    const reused = rows.filter((row) => row.status === 'READY').length;
    for (const row of rows) {
      if (row.status !== 'READY') continue;
      if (row.youtubeVideoId && row.metaVideoId) continue;
      try {
        await this.requestPublish(row.id);
      } catch (error) {
        this.logger.warn(`Render ${row.id} nao entrou na fila de publicacao: ${(error as Error).message}`);
      }
    }
    this.logger.log(
      `Campaign ${campaignId}: ${rows.length} render(s) for link ${campaign.videoLinkId}, ${reused} already rendered`,
    );
    return rows;
  }

  private async normalizeStoredScript(linkId: string, script: TrailerScript): Promise<TrailerScript> {
    const normalized = normalizeStoredTrailer(script);
    const before = scriptHash(script);
    const after = scriptHash(normalized);
    if (before === after) return script;
    await this.prisma.linkTrailer.update({
      where: { linkId },
      data: { script: normalized as unknown as Prisma.InputJsonValue },
    });
    const options = trailerDurationOptionsFor(script);
    this.logger.warn(
      `Trailer do link ${linkId} estava com ${trailerTotalMs(script)}ms em ${script.scenes.length} cena(s) e foi normalizado para ${trailerTotalMs(normalized)}ms em ${normalized.scenes.length} cena(s) (alvo ${options.target}, piso ${options.minSceneMs}ms); hash ${before} virou ${after}`,
    );
    return normalized;
  }

  async claim(workerId: string): Promise<CreativeRender | null> {
    const rows = await this.prisma.$queryRaw<CreativeRender[]>`
      UPDATE "CreativeRender"
         SET "status" = 'RENDERING'::"CreativeRenderStatus",
             "attempts" = "attempts" + 1,
             "lockedAt" = now(),
             "lockedBy" = ${workerId},
             "updatedAt" = now()
       WHERE "id" = (
         SELECT "id"
           FROM "CreativeRender"
          WHERE "status" = 'QUEUED'::"CreativeRenderStatus"
            AND "nextAttemptAt" <= now()
          ORDER BY "createdAt"
            FOR UPDATE SKIP LOCKED
          LIMIT 1
       )
      RETURNING *`;
    return rows[0] ?? null;
  }

  async complete(id: string, result: RenderResult): Promise<CreativeRender> {
    const row = await this.prisma.creativeRender.update({
      where: { id },
      data: {
        status: 'READY',
        filePath: result.filePath,
        bytes: result.bytes,
        durationMs: result.durationMs,
        width: result.width,
        height: result.height,
        youtubeVideoId: result.youtubeVideoId ?? undefined,
        metaVideoId: result.metaVideoId ?? undefined,
        error: null,
        lockedAt: null,
        lockedBy: null,
      },
    });
    await this.notifyOwner(row, 'CAMPAIGN_VIDEO_READY', 'notify.campaignVideoReady', {
      format: row.format,
      seconds: Math.round((row.durationMs ?? row.targetDurationMs) / 1000),
    });
    this.logger.log(`Render ${id} ready: ${result.filePath} (${result.bytes} bytes)`);
    try {
      await this.addToGallery(row);
    } catch (error) {
      this.logger.warn(`Render ${id} nao entrou na galeria do dono: ${(error as Error).message}`);
    }
    try {
      await this.publishReady(id);
    } catch (error) {
      this.logger.error(`Publicacao do render ${id} nao pode nem ser tentada: ${(error as Error).message}`);
    }
    return row;
  }

  async addToGallery(row: CreativeRender): Promise<string | null> {
    if (!row.filePath) return null;
    const delivering = await this.prisma.generationJob.count({
      where: { providerJobId: row.id, status: { in: ['PENDING', 'QUEUED', 'PROCESSING'] } },
    });
    if (delivering > 0) return null;
    const link = await this.prisma.link.findUnique({
      where: { id: row.linkId },
      select: { profile: { select: { userId: true } } },
    });
    if (!link) return null;

    const userId = link.profile.userId;
    const key = buildMediaKey(userId, 'VIDEO', 'mp4');
    const video = await this.storage.get(row.filePath);
    const bytes = video.bytes ?? row.bytes ?? 0;
    await this.storage.put(key, video.body, { contentType: 'video/mp4', contentLength: bytes || undefined });

    let thumbnailKey: string | null = key.replace(/\.mp4$/, '-thumb.jpg');
    try {
      const poster = await this.storage.get(row.filePath.replace(/[^/]+$/, 'thumb.jpg'));
      await this.storage.put(thumbnailKey, poster.body, {
        contentType: 'image/jpeg',
        contentLength: poster.bytes ?? undefined,
      });
    } catch {
      thumbnailKey = null;
    }

    try {
      const asset = await this.prisma.mediaAsset.create({
        data: {
          userId,
          kind: 'VIDEO',
          source: 'AI',
          storageKey: key,
          thumbnailKey,
          mimeType: 'video/mp4',
          bytes,
          width: row.width,
          height: row.height,
          durationMs: row.durationMs,
        },
        select: { id: true },
      });
      this.logger.log(`Render ${row.id} entrou na galeria do usuario ${userId} como ${asset.id}`);
      return asset.id;
    } catch (error) {
      await this.storage.delete(key).catch(() => undefined);
      if (thumbnailKey) await this.storage.delete(thumbnailKey).catch(() => undefined);
      throw error;
    }
  }

  async publishReady(renderId: string): Promise<PublishOutcome> {
    const outcome: PublishOutcome = { renderId, published: [], reused: [], skipped: [], failed: [] };
    const readiness = this.publish.status();
    const targets: { platform: PublishPlatform; ready: boolean; missing: string[]; run: () => Promise<PublishResult> }[] = [
      {
        platform: 'youtube',
        ready: readiness.youtube.ready,
        missing: readiness.youtube.missing,
        run: () => this.publish.publishToYouTube(renderId),
      },
      {
        platform: 'meta',
        ready: readiness.meta.ready,
        missing: readiness.meta.missing,
        run: () => this.publish.publishToMeta(renderId),
      },
    ];

    for (const target of targets) {
      if (!target.ready) {
        outcome.skipped.push(target.platform);
        this.logger.warn(
          `Render ${renderId} nao sobe para ${target.platform}: falta ${target.missing.join(', ') || 'configuracao'}`,
        );
        continue;
      }
      try {
        const result = await target.run();
        if (result.reused) outcome.reused.push(target.platform);
        else outcome.published.push(target.platform);
        this.logger.log(
          `Render ${renderId} ${result.reused ? 'reaproveitou' : 'publicou'} ${target.platform} como ${result.videoId}`,
        );
      } catch (caught) {
        const message = (caught as Error).message || String(caught);
        outcome.failed.push({ platform: target.platform, message, retryable: publishRetryable(caught) });
        this.logger.error(`Render ${renderId} falhou ao publicar em ${target.platform}: ${message}`);
      }
    }

    if (outcome.failed.length > 0) await this.recordPublishFailure(renderId, outcome.failed);
    else if (outcome.published.length + outcome.reused.length > 0) await this.clearPublishError(renderId);
    return outcome;
  }

  async sweepPublishQueue(): Promise<PublishSweepReport> {
    const readiness = this.publish.status();
    const pending: Prisma.CreativeRenderWhereInput[] = [];
    if (readiness.youtube.ready) pending.push({ youtubeVideoId: null });
    if (readiness.meta.ready) pending.push({ metaVideoId: null });
    if (pending.length === 0) return { claimed: 0, published: 0, failed: 0 };

    const now = new Date();
    const candidates = await this.prisma.creativeRender.findMany({
      where: {
        status: 'READY',
        nextAttemptAt: { lte: now },
        attempts: { lt: MAX_PUBLISH_ATTEMPTS },
        OR: pending,
      },
      orderBy: { nextAttemptAt: 'asc' },
      take: PUBLISH_SWEEP_LIMIT,
      select: { id: true },
    });

    const report: PublishSweepReport = { claimed: 0, published: 0, failed: 0 };
    for (const candidate of candidates) {
      const lease = await this.prisma.creativeRender.updateMany({
        where: { id: candidate.id, status: 'READY', nextAttemptAt: { lte: now } },
        data: { nextAttemptAt: new Date(Date.now() + PUBLISH_LEASE_MS) },
      });
      if (lease.count === 0) continue;
      report.claimed += 1;
      const outcome = await this.publishReady(candidate.id);
      report.published += outcome.published.length;
      report.failed += outcome.failed.length;
    }
    if (report.claimed > 0) {
      this.logger.log(
        `Fila de publicacao: ${report.claimed} render(s) retomado(s), ${report.published} enviado(s), ${report.failed} com falha`,
      );
    }
    return report;
  }

  async requestPublish(renderId: string): Promise<boolean> {
    const released = await this.prisma.creativeRender.updateMany({
      where: { id: renderId, status: 'READY' },
      data: { nextAttemptAt: new Date(), attempts: 0 },
    });
    return released.count > 0;
  }

  private async recordPublishFailure(renderId: string, failures: PublishFailure[]): Promise<void> {
    const current = await this.prisma.creativeRender.findUnique({
      where: { id: renderId },
      select: { id: true, attempts: true },
    });
    if (!current) return;
    const retryable = failures.every((failure) => failure.retryable);
    const attempts = retryable ? current.attempts + 1 : MAX_PUBLISH_ATTEMPTS;
    const exhausted = !retryable || attempts >= MAX_PUBLISH_ATTEMPTS;
    const error = failures
      .map((failure) => `${failure.platform}: ${failure.message}`)
      .join(' | ')
      .slice(0, PUBLISH_ERROR_CHARS);
    const nextAttemptAt = new Date(Date.now() + publishRetryDelayMs(attempts));
    const row = await this.prisma.creativeRender.update({
      where: { id: renderId },
      data: { attempts, nextAttemptAt, error },
    });
    if (!exhausted) {
      this.logger.warn(
        `Publicacao do render ${renderId} falhou na tentativa ${attempts}/${MAX_PUBLISH_ATTEMPTS}, nova tentativa em ${nextAttemptAt.toISOString()}`,
      );
      return;
    }
    await this.notifyOwner(row, 'CAMPAIGN_VIDEO_FAILED', 'notify.campaignVideoPublishFailed', {
      format: row.format,
      platform: failures.map((failure) => failure.platform).join(', '),
      reason: failures[0]?.message.slice(0, 200) ?? '',
    });
    this.logger.error(`Publicacao do render ${renderId} desistiu depois de ${attempts} tentativa(s): ${error}`);
  }

  private async clearPublishError(renderId: string): Promise<void> {
    await this.prisma.creativeRender.updateMany({
      where: { id: renderId, status: 'READY', error: { not: null } },
      data: { error: null },
    });
  }

  async fail(id: string, error: string): Promise<CreativeRender | null> {
    const current = await this.prisma.creativeRender.findUnique({
      where: { id },
      select: { id: true, attempts: true },
    });
    if (!current) return null;
    if (current.attempts >= MAX_RENDER_ATTEMPTS) return this.giveUp(id, error);
    const nextAttemptAt = new Date(Date.now() + retryDelayMs(current.attempts));
    const row = await this.prisma.creativeRender.update({
      where: { id },
      data: { status: 'QUEUED', nextAttemptAt, lockedAt: null, lockedBy: null, error },
    });
    this.logger.warn(
      `Render ${id} failed on attempt ${current.attempts}/${MAX_RENDER_ATTEMPTS}, retrying at ${nextAttemptAt.toISOString()}: ${error}`,
    );
    return row;
  }

  async reap(): Promise<ReapReport> {
    const threshold = new Date(Date.now() - STALE_LOCK_MS);
    const stale = await this.prisma.creativeRender.findMany({
      where: { status: 'RENDERING', lockedAt: { lt: threshold } },
      select: { id: true, attempts: true },
    });
    if (stale.length === 0) return { requeued: 0, failed: 0 };

    const retryable = stale.filter((row) => row.attempts < MAX_RENDER_ATTEMPTS).map((row) => row.id);
    const exhausted = stale.filter((row) => row.attempts >= MAX_RENDER_ATTEMPTS).map((row) => row.id);

    if (retryable.length > 0) {
      await this.prisma.creativeRender.updateMany({
        where: { id: { in: retryable }, status: 'RENDERING' },
        data: { status: 'QUEUED', nextAttemptAt: new Date(), lockedAt: null, lockedBy: null, error: STALE_LOCK_ERROR },
      });
    }
    for (const id of exhausted) await this.giveUp(id, STALE_LOCK_ERROR);

    this.logger.warn(`Reaper found ${stale.length} stuck render(s): ${retryable.length} requeued, ${exhausted.length} given up`);
    return { requeued: retryable.length, failed: exhausted.length };
  }

  private async giveUp(id: string, error: string): Promise<CreativeRender> {
    const row = await this.prisma.creativeRender.update({
      where: { id },
      data: { status: 'FAILED', lockedAt: null, lockedBy: null, error },
    });
    await this.notifyOwner(row, 'CAMPAIGN_VIDEO_FAILED', 'notify.campaignVideoFailed', {
      format: row.format,
      reason: error,
    });
    this.logger.error(`Render ${id} gave up after ${row.attempts} attempt(s): ${error}`);
    return row;
  }

  private formatsFor(channels: { channel: AdChannel; active: boolean }[]): RenderFormat[] {
    const active = channels.filter((entry) => entry.active).map((entry) => CHANNEL_FORMATS[entry.channel]);
    const unique = [...new Set(active)];
    return unique.length > 0 ? unique : [FALLBACK_FORMAT];
  }

  private async notifyOwner(
    row: CreativeRender,
    type: 'CAMPAIGN_VIDEO_READY' | 'CAMPAIGN_VIDEO_FAILED',
    key: string,
    params: Record<string, string | number>,
  ): Promise<void> {
    const link = await this.prisma.link.findUnique({
      where: { id: row.linkId },
      select: { label: true, profile: { select: { userId: true } } },
    });
    if (!link) return;
    const campaign = await this.prisma.campaign.findFirst({
      where: { videoLinkId: row.linkId },
      orderBy: { updatedAt: 'desc' },
      select: { id: true },
    });
    await this.notifications.push({
      userId: link.profile.userId,
      type,
      titleKey: `${key}.title`,
      bodyKey: `${key}.body`,
      params: { link: link.label ?? '', ...params },
      campaignId: campaign?.id ?? null,
    });
  }

  private async cycle(): Promise<ReapReport> {
    const report = await this.reap();
    try {
      await this.sweepPublishQueue();
    } catch (error) {
      this.logger.warn(`Fila de publicacao falhou: ${(error as Error).message}`);
    }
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
      this.logger.warn(`Render reaper failed: ${(error as Error).message}`);
    } finally {
      this.rearm(REAP_INTERVAL_MS);
    }
  }
}
