import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.types.js';
import { assertAllowedUpload, buildMediaKey, sha256 } from '../storage/storage.keys.js';
import type { GenerationJob, MediaAsset } from '../generated/prisma/client.js';
import type { GenerationStatus, MediaKind } from '../generated/prisma/enums.js';
import { MEDIA_PROVIDER_CONFIG, type MediaProviderConfig } from './media-provider.config.js';
import {
  MEDIA_GENERATION_PROVIDER,
  MediaProviderException,
  TERMINAL_MEDIA_STATES,
  type MediaGenerationFile,
  type MediaGenerationHandle,
  type MediaGenerationProvider,
  type MediaGenerationStatus,
} from './media-provider.js';
import { ProfileInsightService } from './profile-insight.service.js';
import { buildGenerationPrompt, insightGaps, readInsight } from './generation.prompt.js';
import type { ProfileAnalysis } from './profile-insight.schema.js';
import type { CreateGenerationDto } from './dto/generation.dto.js';

export const MAX_AI_GENERATIONS = 5;
export const MAX_GENERATION_ATTEMPTS = 3;
export const RETRY_BASE_MS = 30_000;
export const STALE_LOCK_MS = 1_800_000;
export const TICK_INTERVAL_MS = 15_000;
export const BOOT_DELAY_MS = 5_000;

export const OPEN_STATUSES: readonly GenerationStatus[] = ['PENDING', 'QUEUED', 'PROCESSING'];
const STALE_LOCK_ERROR = 'o processamento da geração parou de responder';
const QUOTA_MESSAGE = `Você já usou as ${MAX_AI_GENERATIONS} gerações de IA incluídas na conta.`;
const NEED_CONTEXT_MESSAGE =
  'Ainda não há material suficiente para analisar esse perfil. Envie mais contexto antes de gerar.';
export const VIDEO_NEEDS_LINK_MESSAGE =
  'Escolha de qual rede o vídeo vai falar: o roteiro e a renderização saem do conteúdo daquele link.';
export const VIDEO_WITHOUT_RENDER = 'o vídeo ficou sem render na fila';

export class AlreadyDeliveredError extends Error {}
export class QuotaExhaustedError extends Error {}

export interface GenerationUsage {
  limit: number;
  used: number;
  remaining: number;
  label: string;
}

export interface GenerationView {
  id: string;
  kind: MediaKind;
  status: GenerationStatus;
  prompt: string;
  insightId: string | null;
  provider: string | null;
  attempts: number;
  error: string | null;
  countedAt: Date | null;
  canceledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  asset: { id: string; kind: MediaKind; mimeType: string; bytes: number; url: string | null } | null;
}

export interface ReapReport {
  requeued: number;
  failed: number;
}

export interface DeliveredUpload {
  key: string;
  checksum: string;
  contentType: string;
  bytes: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
}

type JobWithAsset = GenerationJob & { asset: MediaAsset | null };

export function retryDelayMs(attempts: number): number {
  return RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1);
}

export const REDACTED_DETAIL = '[detalhe interno omitido]';
export const GENERIC_FAILURE_MESSAGE = 'a geração falhou por um erro interno';
export const MAX_FAILURE_REASON_CHARS = 240;

const SECRET_PATTERNS: readonly RegExp[] = [
  /https?:\/\/\S+/gi,
  /[A-Za-z]:[\\/][^\s"']+/g,
  /users\/[0-9a-f-]{36}\/[^\s"']*/gi,
  /(?:\/[\w.@-]+){2,}\/?/g,
  /\b(?:r8_|sk-|ghp_|AKIA|Bearer\s+)[A-Za-z0-9._-]{6,}/gi,
];

export function publicFailureReason(message: string | null | undefined): string {
  const flattened = (message ?? '').replace(/\s+/g, ' ').trim();
  if (!flattened) return GENERIC_FAILURE_MESSAGE;
  let safe = flattened;
  for (const pattern of SECRET_PATTERNS) safe = safe.replace(pattern, REDACTED_DETAIL);
  safe = safe.replace(/(\[detalhe interno omitido\]\s*)+/g, `${REDACTED_DETAIL} `).trim();
  if (safe.length > MAX_FAILURE_REASON_CHARS) safe = `${safe.slice(0, MAX_FAILURE_REASON_CHARS - 1).trimEnd()}…`;
  return safe.replace(new RegExp(`^${REDACTED_DETAIL.replace(/[[\]]/g, '\\$&')}$`), GENERIC_FAILURE_MESSAGE);
}

@Injectable()
export class GenerationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GenerationsService.name);
  private readonly workerId = `gen-${process.pid}-${randomUUID().slice(0, 8)}`;
  private timer: NodeJS.Timeout | null = null;
  private inflight: Promise<void> | null = null;
  private stopped = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly insights: ProfileInsightService,
    @Inject(MEDIA_GENERATION_PROVIDER) private readonly provider: MediaGenerationProvider,
    @Inject(MEDIA_PROVIDER_CONFIG) private readonly config: MediaProviderConfig,
  ) {}

  onModuleInit(): void {
    if (!this.config.workerEnabled) {
      this.logger.warn('GENERATION_WORKER_ENABLED=false: generation jobs will not be processed by this instance');
      return;
    }
    this.rearm(BOOT_DELAY_MS);
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  async usage(userId: string): Promise<GenerationUsage> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { aiGenerationsUsed: true } });
    const used = Math.min(Math.max(user?.aiGenerationsUsed ?? 0, 0), MAX_AI_GENERATIONS);
    return {
      limit: MAX_AI_GENERATIONS,
      used,
      remaining: MAX_AI_GENERATIONS - used,
      label: `${used} de ${MAX_AI_GENERATIONS}`,
    };
  }

  async list(userId: string): Promise<{ usage: GenerationUsage; items: GenerationView[] }> {
    const [usage, jobs] = await Promise.all([
      this.usage(userId),
      this.prisma.generationJob.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: { asset: true },
      }),
    ]);
    const items = await Promise.all(jobs.map((job) => this.view(job)));
    return { usage, items };
  }

  async get(userId: string, id: string): Promise<GenerationView> {
    const job = await this.prisma.generationJob.findFirst({ where: { id, userId }, include: { asset: true } });
    if (!job) throw new NotFoundException('Geração não encontrada.');
    return this.view(job);
  }

  async create(userId: string, dto: CreateGenerationDto): Promise<GenerationView> {
    const idempotencyKey = dto.idempotencyKey?.trim() || randomUUID();
    const existing = await this.prisma.generationJob.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      include: { asset: true },
    });
    if (existing) {
      this.logger.log(`Generation request ${idempotencyKey} for user ${userId} reused job ${existing.id}`);
      return this.view(existing);
    }
    const usage = await this.usage(userId);
    if (usage.remaining <= 0) throw new ForbiddenException({ message: QUOTA_MESSAGE, usage });
    const insight = await this.resolveInsight(userId, dto);
    const stored = readInsight(insight);
    if (!stored.usable || !stored.analysis) {
      throw new BadRequestException({
        message: NEED_CONTEXT_MESSAGE,
        insightId: insight.id,
        missingContext: insightGaps(insight),
      });
    }
    const prompt = buildGenerationPrompt(dto.kind, stored.analysis, dto.brief);
    const id = randomUUID();
    let handle: MediaGenerationHandle | null = null;
    if (dto.kind === 'VIDEO') {
      if (!dto.linkId) throw new BadRequestException({ message: VIDEO_NEEDS_LINK_MESSAGE, insightId: insight.id });
      handle = await this.provider.startVideo({
        jobId: id,
        userId,
        prompt,
        analysis: stored.analysis,
        linkId: dto.linkId,
        brief: dto.brief?.trim() || null,
      });
    }
    const job = await this.prisma.generationJob.upsert({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      create: {
        id,
        userId,
        idempotencyKey,
        kind: dto.kind,
        status: 'QUEUED',
        prompt,
        insightId: insight.id,
        provider: handle?.provider ?? this.provider.name,
        providerJobId: handle?.providerJobId ?? null,
      },
      update: {},
      include: { asset: true },
    });
    this.logger.log(`Generation ${job.id} queued for user ${userId} (${job.kind}, insight ${insight.id})`);
    return this.view(job);
  }

  async cancel(userId: string, id: string): Promise<GenerationView> {
    const job = await this.prisma.generationJob.findFirst({ where: { id, userId }, include: { asset: true } });
    if (!job) throw new NotFoundException('Geração não encontrada.');
    if (!OPEN_STATUSES.includes(job.status)) return this.view(job);
    const canceled = await this.prisma.generationJob.updateMany({
      where: { id, userId, status: { in: [...OPEN_STATUSES] } },
      data: { status: 'CANCELED', canceledAt: new Date(), lockedAt: null, lockedBy: null },
    });
    if (canceled.count === 1 && job.providerJobId) {
      await this.provider.cancel(job.providerJobId);
    }
    this.logger.log(`Generation ${id} canceled by user ${userId} without consuming a generation`);
    return this.get(userId, id);
  }

  async claim(workerId: string): Promise<GenerationJob | null> {
    const rows = await this.prisma.$queryRaw<GenerationJob[]>`
      UPDATE "GenerationJob"
         SET "status" = 'PROCESSING'::"GenerationStatus",
             "attempts" = "attempts" + 1,
             "lockedAt" = now(),
             "lockedBy" = ${workerId},
             "updatedAt" = now()
       WHERE "id" = (
         SELECT "id"
           FROM "GenerationJob"
          WHERE "status" = 'QUEUED'::"GenerationStatus"
            AND "nextAttemptAt" <= now()
            AND "canceledAt" IS NULL
          ORDER BY "createdAt"
            FOR UPDATE SKIP LOCKED
          LIMIT 1
       )
      RETURNING *`;
    return rows[0] ?? null;
  }

  async process(job: GenerationJob): Promise<GenerationJob | null> {
    try {
      if (job.kind === 'IMAGE') {
        const file = await this.provider.composeImage({
          jobId: job.id,
          userId: job.userId,
          prompt: job.prompt,
          analysis: await this.analysisFor(job),
        });
        if (await this.isCanceled(job.id)) return this.markCanceled(job.id);
        return await this.deliver(job, file);
      }
      if (!job.providerJobId) return this.fail(job.id, VIDEO_WITHOUT_RENDER);
      const status = await this.awaitTerminal(job, job.providerJobId);
      if (status.state === 'CANCELED') return this.markCanceled(job.id);
      if (status.state !== 'SUCCEEDED' || !status.fileRef) {
        return this.fail(job.id, status.error ?? 'o render não devolveu o arquivo final');
      }
      const file = await this.provider.download(status.fileRef, job.kind);
      return await this.deliver(job, file);
    } catch (error) {
      if (error instanceof MediaProviderException) {
        this.logger.warn(`Generation ${job.id} failed on ${error.provider} during ${error.stage}`);
      }
      return this.fail(job.id, (error as Error).message);
    }
  }

  async deliver(job: GenerationJob, file: MediaGenerationFile): Promise<GenerationJob | null> {
    assertAllowedUpload(file.contentType, file.bytes);
    const key = buildMediaKey(job.userId, job.kind, file.extension);
    const checksum = sha256(file.data);
    await this.storage.put(key, file.data, { contentType: file.contentType, checksum });
    const upload: DeliveredUpload = {
      key,
      checksum,
      contentType: file.contentType,
      bytes: file.bytes,
      width: file.width,
      height: file.height,
      durationMs: file.durationMs,
    };
    try {
      return await this.commit(job, upload);
    } catch (error) {
      await this.storage.delete(key).catch(() => undefined);
      if (error instanceof AlreadyDeliveredError) {
        const current = await this.prisma.generationJob.findUnique({ where: { id: job.id } });
        if (current?.canceledAt || current?.status === 'CANCELED') {
          this.logger.warn(`Generation ${job.id} was canceled before the delivery landed; nothing was counted`);
        } else {
          this.logger.warn(`Generation ${job.id} was already delivered; the retry did not consume a new generation`);
        }
        return current;
      }
      if (error instanceof QuotaExhaustedError) {
        this.logger.warn(`Generation ${job.id} finished after user ${job.userId} hit the limit; nothing was counted`);
        return this.giveUp(job.id, QUOTA_MESSAGE);
      }
      throw error;
    }
  }

  async fail(id: string, error: string): Promise<GenerationJob | null> {
    const current = await this.prisma.generationJob.findUnique({
      where: { id },
      select: { id: true, attempts: true, status: true, canceledAt: true },
    });
    if (!current) return null;
    if (current.canceledAt || current.status === 'CANCELED') return this.markCanceled(id);
    if (current.attempts >= MAX_GENERATION_ATTEMPTS) return this.giveUp(id, error);
    const nextAttemptAt = new Date(Date.now() + retryDelayMs(current.attempts));
    const row = await this.prisma.generationJob.update({
      where: { id },
      data: {
        status: 'QUEUED',
        nextAttemptAt,
        lockedAt: null,
        lockedBy: null,
        providerJobId: null,
        error: publicFailureReason(error),
      },
    });
    this.logger.warn(
      `Generation ${id} failed on attempt ${current.attempts}/${MAX_GENERATION_ATTEMPTS}, retrying at ${nextAttemptAt.toISOString()}: ${error}`,
    );
    return row;
  }

  async reap(): Promise<ReapReport> {
    const threshold = new Date(Date.now() - STALE_LOCK_MS);
    const stale = await this.prisma.generationJob.findMany({
      where: { status: 'PROCESSING', lockedAt: { lt: threshold } },
      select: { id: true, attempts: true },
    });
    if (stale.length === 0) return { requeued: 0, failed: 0 };
    const retryable = stale.filter((row) => row.attempts < MAX_GENERATION_ATTEMPTS).map((row) => row.id);
    const exhausted = stale.filter((row) => row.attempts >= MAX_GENERATION_ATTEMPTS).map((row) => row.id);
    if (retryable.length > 0) {
      await this.prisma.generationJob.updateMany({
        where: { id: { in: retryable }, status: 'PROCESSING' },
        data: {
          status: 'QUEUED',
          nextAttemptAt: new Date(),
          lockedAt: null,
          lockedBy: null,
          providerJobId: null,
          error: STALE_LOCK_ERROR,
        },
      });
    }
    for (const id of exhausted) await this.giveUp(id, STALE_LOCK_ERROR);
    this.logger.warn(
      `Generation reaper found ${stale.length} stuck job(s): ${retryable.length} requeued, ${exhausted.length} given up`,
    );
    return { requeued: retryable.length, failed: exhausted.length };
  }

  async drain(limit = this.config.workerBatchSize): Promise<number> {
    let handled = 0;
    for (let slot = 0; slot < limit; slot++) {
      const job = await this.claim(this.workerId);
      if (!job) break;
      await this.process(job);
      handled++;
    }
    return handled;
  }

  private async commit(job: GenerationJob, upload: DeliveredUpload): Promise<GenerationJob> {
    const countedAt = new Date();
    return this.prisma.$transaction(async (tx) => {
      const asset = await tx.mediaAsset.create({
        data: {
          userId: job.userId,
          kind: job.kind,
          source: 'AI',
          storageKey: upload.key,
          mimeType: upload.contentType,
          bytes: upload.bytes,
          checksum: upload.checksum,
          width: upload.width,
          height: upload.height,
          durationMs: upload.durationMs,
        },
      });
      const marked = await tx.generationJob.updateMany({
        where: { id: job.id, userId: job.userId, countedAt: null, canceledAt: null, status: { not: 'COMPLETED' } },
        data: {
          status: 'COMPLETED',
          assetId: asset.id,
          countedAt,
          error: null,
          lockedAt: null,
          lockedBy: null,
        },
      });
      if (marked.count !== 1) throw new AlreadyDeliveredError(job.id);
      const counted = await tx.$executeRaw`
        UPDATE "User"
           SET "aiGenerationsUsed" = "aiGenerationsUsed" + 1,
               "updatedAt" = now()
         WHERE "id" = ${job.userId}::uuid
           AND "aiGenerationsUsed" < ${MAX_AI_GENERATIONS}`;
      if (counted !== 1) throw new QuotaExhaustedError(job.userId);
      this.logger.log(`Generation ${job.id} delivered as asset ${asset.id} and counted for user ${job.userId}`);
      return { ...job, status: 'COMPLETED' as GenerationStatus, assetId: asset.id, countedAt, error: null };
    });
  }

  private async analysisFor(job: GenerationJob): Promise<ProfileAnalysis | null> {
    if (!job.insightId) return null;
    const insight = await this.prisma.profileInsight.findUnique({
      where: { id: job.insightId },
      select: { raw: true, summary: true },
    });
    return insight ? readInsight(insight).analysis : null;
  }

  private async awaitTerminal(job: GenerationJob, providerJobId: string): Promise<MediaGenerationStatus> {
    const budget = this.config.videoDeadlineMs;
    const deadline = Date.now() + budget;
    for (;;) {
      const status = await this.provider.status(providerJobId);
      if (TERMINAL_MEDIA_STATES.includes(status.state)) return status;
      if (await this.isCanceled(job.id)) {
        await this.provider.cancel(providerJobId);
        return { state: 'CANCELED', fileRef: null, error: null };
      }
      if (Date.now() + this.config.pollIntervalMs >= deadline) {
        throw new Error(`o render não concluiu o vídeo em ${Math.round(budget / 1000)}s`);
      }
      await this.delay(this.config.pollIntervalMs);
    }
  }

  private async isCanceled(id: string): Promise<boolean> {
    const row = await this.prisma.generationJob.findUnique({ where: { id }, select: { canceledAt: true, status: true } });
    return row === null || row.canceledAt !== null || row.status === 'CANCELED';
  }

  private async markCanceled(id: string): Promise<GenerationJob | null> {
    const row = await this.prisma.generationJob.update({
      where: { id },
      data: { status: 'CANCELED', canceledAt: new Date(), lockedAt: null, lockedBy: null },
    });
    this.logger.log(`Generation ${id} ended as canceled without consuming a generation`);
    return row;
  }

  private async giveUp(id: string, error: string): Promise<GenerationJob> {
    const row = await this.prisma.generationJob.update({
      where: { id },
      data: { status: 'FAILED', lockedAt: null, lockedBy: null, error: publicFailureReason(error) },
    });
    this.logger.error(`Generation ${id} gave up after ${row.attempts} attempt(s) without consuming a generation: ${error}`);
    return row;
  }

  private async resolveInsight(userId: string, dto: CreateGenerationDto) {
    if (dto.insightId) {
      const insight = await this.insights.findForUser(userId, dto.insightId);
      if (!insight) throw new NotFoundException('Análise de perfil não encontrada.');
      return insight;
    }
    if (!dto.url && !dto.content) {
      throw new BadRequestException({
        message: NEED_CONTEXT_MESSAGE,
        missingContext: ['informe a URL do perfil ou cole o conteúdo que descreve o trabalho'],
      });
    }
    return this.insights.analyze(userId, { platform: dto.platform ?? null, url: dto.url ?? null, content: dto.content ?? null });
  }

  private async view(job: JobWithAsset): Promise<GenerationView> {
    const asset = job.asset
      ? {
          id: job.asset.id,
          kind: job.asset.kind,
          mimeType: job.asset.mimeType,
          bytes: job.asset.bytes,
          url: await this.storage
            .signedUrl(job.asset.storageKey)
            .catch(() => null),
        }
      : null;
    return {
      id: job.id,
      kind: job.kind,
      status: job.status,
      prompt: job.prompt,
      insightId: job.insightId,
      provider: job.provider,
      attempts: job.attempts,
      error: job.error,
      countedAt: job.countedAt,
      canceledAt: job.canceledAt,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      asset,
    };
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      timer.unref();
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
      const run = this.sweep().finally(() => {
        this.inflight = null;
      });
      this.inflight = run;
      await run;
    } catch (error) {
      this.logger.warn(`Generation sweep failed: ${(error as Error).message}`);
    } finally {
      this.rearm(TICK_INTERVAL_MS);
    }
  }

  private async sweep(): Promise<void> {
    await this.reap();
    await this.drain();
  }
}
