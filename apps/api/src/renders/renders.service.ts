import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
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

export function retryDelayMs(attempts: number): number {
  return RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1);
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
    return row;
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
      const run = this.reap().finally(() => {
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
