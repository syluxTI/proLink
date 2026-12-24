import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GENERIC_FAILURE_MESSAGE,
  GenerationsService,
  VIDEO_NEEDS_LINK_MESSAGE,
  VIDEO_WITHOUT_RENDER,
  MAX_AI_GENERATIONS,
  MAX_FAILURE_REASON_CHARS,
  MAX_GENERATION_ATTEMPTS,
  publicFailureReason,
  REDACTED_DETAIL,
  retryDelayMs,
  RETRY_BASE_MS,
} from './generations.service.js';
import {
  type MediaGenerationFile,
  type MediaGenerationHandle,
  type MediaGenerationProvider,
  type MediaGenerationStatus,
} from './media-provider.js';
import { MediaProviderException } from './media-provider.js';
import type { MediaProviderConfig } from './media-provider.config.js';
import type { ProfileInsightService } from './profile-insight.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { StorageService } from '../storage/storage.types.js';
import type { GenerationJob, MediaAsset, ProfileInsight } from '../generated/prisma/client.js';
import type { GenerationStatus, MediaKind } from '../generated/prisma/enums.js';
import type { ProfileAnalysis } from './profile-insight.schema.js';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER_USER = '22222222-2222-4222-8222-222222222222';
const LINK = '33333333-3333-4333-8333-333333333333';
const NOW = new Date('2026-12-22T12:00:00.000Z');

function analysis(overrides: Partial<ProfileAnalysis> = {}): ProfileAnalysis {
  return {
    hasEnoughMaterial: true,
    missingContext: [],
    niche: 'confeitaria artesanal',
    subNiches: ['bolos de casamento'],
    positioning: 'Confeitaria autoral com ingredientes locais',
    valueProposition: 'Bolos sob encomenda com assinatura visual propria',
    audience: 'noivas de 25 a 40 anos em Sao Paulo',
    language: 'portugues do Brasil, informal',
    toneOfVoice: 'acolhedor e direto',
    visualIdentity: 'fundos claros, luz natural, close nos detalhes',
    palette: ['#F2E8DC', '#8C5A3B'],
    formats: ['carrossel', 'bastidores'],
    themes: ['processo artesanal', 'encomendas'],
    editorialPreferences: ['sem texto sobre a foto'],
    narrativeStructure: 'bastidor, resultado, convite',
    recognizableTraits: ['luz natural', 'mesa de madeira'],
    summary: 'Confeitaria autoral de bolos sob encomenda em Sao Paulo',
    ...overrides,
  };
}

function insight(overrides: Partial<ProfileInsight> = {}, analysisOverrides: Partial<ProfileAnalysis> = {}): ProfileInsight {
  const parsed = analysis(analysisOverrides);
  return {
    id: 'insight-1',
    userId: USER,
    platform: 'INSTAGRAM',
    sourceUrl: 'https://exemplo.com.br',
    sourceHash: 'hash-1',
    niche: parsed.niche,
    positioning: parsed.positioning,
    audience: parsed.audience,
    toneOfVoice: parsed.toneOfVoice,
    palette: parsed.palette,
    formats: parsed.formats,
    themes: parsed.themes,
    summary: parsed.summary,
    raw: { analysis: parsed, usable: true, material: { gaps: [] } },
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  } as ProfileInsight;
}

function job(overrides: Partial<GenerationJob> = {}): GenerationJob {
  return {
    id: 'job-1',
    userId: USER,
    idempotencyKey: 'key-00000001',
    kind: 'IMAGE' as MediaKind,
    status: 'QUEUED' as GenerationStatus,
    prompt: 'prompt',
    insightId: 'insight-1',
    provider: 'claude-composition',
    providerJobId: null,
    attempts: 1,
    nextAttemptAt: NOW,
    lockedAt: NOW,
    lockedBy: 'worker-1',
    assetId: null,
    countedAt: null,
    canceledAt: null,
    error: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  } as GenerationJob;
}

function file(overrides: Partial<MediaGenerationFile> = {}): MediaGenerationFile {
  const data = Buffer.from('fake-composition-bytes');
  return {
    data,
    contentType: 'image/webp',
    extension: 'webp',
    bytes: data.byteLength,
    width: 1080,
    height: 1350,
    durationMs: null,
    ...overrides,
  };
}

function videoFile(overrides: Partial<MediaGenerationFile> = {}): MediaGenerationFile {
  const data = Buffer.from('fake-mp4-bytes');
  return {
    data,
    contentType: 'video/mp4',
    extension: 'mp4',
    bytes: data.byteLength,
    width: 1080,
    height: 1920,
    durationMs: 15_000,
    ...overrides,
  };
}

interface Store {
  jobs: Map<string, GenerationJob>;
  assets: Map<string, MediaAsset>;
  used: Map<string, number>;
}

function matches(row: GenerationJob, where: Record<string, unknown>): boolean {
  for (const [key, expected] of Object.entries(where)) {
    const actual = (row as unknown as Record<string, unknown>)[key];
    if (expected === null) {
      if (actual !== null) return false;
      continue;
    }
    if (expected && typeof expected === 'object') {
      const filter = expected as { not?: unknown; in?: unknown[] };
      if ('not' in filter && actual === filter.not) return false;
      if ('in' in filter && !(filter.in as unknown[]).includes(actual)) return false;
      continue;
    }
    if (actual !== expected) return false;
  }
  return true;
}

interface Journal {
  jobs: Map<string, GenerationJob | undefined>;
  assets: string[];
  used: Map<string, number>;
}

function buildPrisma(store: Store) {
  let assetSeq = 0;

  const updateMany = (journal?: Journal) =>
    vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Partial<GenerationJob> }) => {
      let count = 0;
      for (const row of store.jobs.values()) {
        if (!matches(row, where)) continue;
        if (journal && !journal.jobs.has(row.id)) journal.jobs.set(row.id, row);
        store.jobs.set(row.id, { ...row, ...data } as GenerationJob);
        count++;
      }
      return { count };
    });

  const buildTx = (journal: Journal) => ({
    mediaAsset: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const asset = { id: `asset-${++assetSeq}`, createdAt: NOW, deletedAt: null, ...data } as unknown as MediaAsset;
        store.assets.set(asset.id, asset);
        journal.assets.push(asset.id);
        return asset;
      }),
    },
    generationJob: { updateMany: updateMany(journal) },
    $executeRaw: vi.fn(async (_sql: TemplateStringsArray, userId: string, limit: number) => {
      const current = store.used.get(userId) ?? 0;
      if (current >= limit) return 0;
      if (!journal.used.has(userId)) journal.used.set(userId, current);
      store.used.set(userId, current + 1);
      return 1;
    }),
  });

  const prisma = {
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
        aiGenerationsUsed: store.used.get(where.id) ?? 0,
      })),
    },
    generationJob: {
      findUnique: vi.fn(async ({ where }: { where: { id?: string; userId_idempotencyKey?: { userId: string; idempotencyKey: string } } }) => {
        if (where.id) return store.jobs.get(where.id) ?? null;
        const key = where.userId_idempotencyKey;
        if (!key) return null;
        return (
          [...store.jobs.values()].find(
            (row) => row.userId === key.userId && row.idempotencyKey === key.idempotencyKey,
          ) ?? null
        );
      }),
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const found = [...store.jobs.values()].find((row) => matches(row, where));
        return found ? { ...found, asset: found.assetId ? (store.assets.get(found.assetId) ?? null) : null } : null;
      }),
      findMany: vi.fn(async ({ where }: { where: { userId: string } }) =>
        [...store.jobs.values()]
          .filter((row) => row.userId === where.userId)
          .map((row) => ({ ...row, asset: row.assetId ? (store.assets.get(row.assetId) ?? null) : null })),
      ),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<GenerationJob> }) => {
        const current = store.jobs.get(where.id);
        if (!current) throw new Error(`job ${where.id} not found`);
        const next = { ...current, ...data } as GenerationJob;
        store.jobs.set(next.id, next);
        return next;
      }),
      updateMany: updateMany(),
      upsert: vi.fn(
        async ({
          where,
          create,
        }: {
          where: { userId_idempotencyKey: { userId: string; idempotencyKey: string } };
          create: Record<string, unknown>;
        }) => {
          const key = where.userId_idempotencyKey;
          const existing = [...store.jobs.values()].find(
            (row) => row.userId === key.userId && row.idempotencyKey === key.idempotencyKey,
          );
          if (existing) return { ...existing, asset: null };
          const row = job({ id: `job-${store.jobs.size + 1}`, attempts: 0, lockedAt: null, lockedBy: null, ...create });
          store.jobs.set(row.id, row);
          return { ...row, asset: null };
        },
      ),
    },
    profileInsight: {
      findUnique: vi.fn(async () => ({ raw: insight().raw, summary: insight().summary })),
    },
    $queryRaw: vi.fn(async (..._args: unknown[]) => [] as unknown[]),
    $transaction: vi.fn(async (fn: (client: ReturnType<typeof buildTx>) => Promise<unknown>) => {
      const journal: Journal = { jobs: new Map(), assets: [], used: new Map() };
      try {
        return await fn(buildTx(journal));
      } catch (error) {
        for (const [id, previous] of journal.jobs) {
          if (previous) store.jobs.set(id, previous);
          else store.jobs.delete(id);
        }
        for (const id of journal.assets) store.assets.delete(id);
        for (const [userId, previous] of journal.used) store.used.set(userId, previous);
        throw error;
      }
    }),
  };
  return prisma;
}

function buildProvider() {
  return {
    name: 'claude-composition',
    composeImage: vi.fn(async (): Promise<MediaGenerationFile> => file()),
    startVideo: vi.fn(
      async (): Promise<MediaGenerationHandle> => ({ provider: 'claude-composition', providerJobId: 'render-1', state: 'PENDING' }),
    ),
    status: vi.fn(async (): Promise<MediaGenerationStatus> => ({ state: 'SUCCEEDED', fileRef: 'render-1', error: null })),
    cancel: vi.fn(async () => undefined),
    download: vi.fn(async (): Promise<MediaGenerationFile> => videoFile()),
  };
}

function config(overrides: Partial<MediaProviderConfig> = {}): MediaProviderConfig {
  return {
    imageWidth: 1080,
    imageHeight: 1350,
    imageQuality: 90,
    fontFamily: 'Noto Sans, sans-serif',
    maxImageBytes: 5 * 1024 * 1024,
    maxVideoBytes: 50 * 1024 * 1024,
    pollIntervalMs: 1,
    videoDeadlineMs: 10_000,
    workerEnabled: false,
    workerBatchSize: 2,
    ...overrides,
  };
}

describe('GenerationsService', () => {
  let store: Store;
  let prisma: ReturnType<typeof buildPrisma>;
  let storage: { put: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn>; signedUrl: ReturnType<typeof vi.fn> };
  let insights: { analyze: ReturnType<typeof vi.fn>; findForUser: ReturnType<typeof vi.fn> };
  let provider: ReturnType<typeof buildProvider>;

  const build = (providerConfig = config()) =>
    new GenerationsService(
      prisma as unknown as PrismaService,
      storage as unknown as StorageService,
      insights as unknown as ProfileInsightService,
      provider as unknown as MediaGenerationProvider,
      providerConfig,
    );

  beforeEach(() => {
    store = { jobs: new Map(), assets: new Map(), used: new Map() };
    prisma = buildPrisma(store);
    storage = {
      put: vi.fn(async () => undefined),
      delete: vi.fn(async () => undefined),
      signedUrl: vi.fn(async (key: string) => `https://signed/${key}`),
    };
    insights = {
      analyze: vi.fn(async () => insight()),
      findForUser: vi.fn(async (userId: string, id: string) => (userId === USER ? insight({ id }) : null)),
    };
    provider = buildProvider();
  });

  describe('usage', () => {
    it('reports how many of the five generations are left', async () => {
      store.used.set(USER, 3);
      await expect(build().usage(USER)).resolves.toEqual({ limit: 5, used: 3, remaining: 2, label: '3 de 5' });
    });

    it('never reports more than the limit as used', async () => {
      store.used.set(USER, 9);
      await expect(build().usage(USER)).resolves.toMatchObject({ used: 5, remaining: 0 });
    });
  });

  describe('create', () => {
    it('queues the job without consuming a generation', async () => {
      const view = await build().create(USER, { kind: 'IMAGE' as MediaKind, url: 'https://exemplo.com.br' });
      expect(view.status).toBe('QUEUED');
      expect(view.countedAt).toBeNull();
      expect(store.used.get(USER) ?? 0).toBe(0);
    });

    it('builds the prompt from the profile insight', async () => {
      const view = await build().create(USER, { kind: 'IMAGE' as MediaKind, url: 'https://exemplo.com.br' });
      expect(view.prompt).toContain('confeitaria artesanal');
      expect(view.prompt).toContain('#F2E8DC');
      expect(view.prompt).toContain('acolhedor e direto');
    });

    it('reuses the same job for a repeated idempotency key', async () => {
      const service = build();
      const first = await service.create(USER, { kind: 'IMAGE' as MediaKind, idempotencyKey: 'abc-12345', url: 'https://exemplo.com.br' });
      const second = await service.create(USER, { kind: 'IMAGE' as MediaKind, idempotencyKey: 'abc-12345', url: 'https://exemplo.com.br' });
      expect(second.id).toBe(first.id);
      expect(store.jobs.size).toBe(1);
      expect(insights.analyze).toHaveBeenCalledOnce();
    });

    it('refuses when the five generations are gone', async () => {
      store.used.set(USER, MAX_AI_GENERATIONS);
      await expect(build().create(USER, { kind: 'IMAGE' as MediaKind, url: 'https://exemplo.com.br' })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(store.jobs.size).toBe(0);
    });

    it('asks for more context instead of generating from a thin analysis', async () => {
      insights.analyze.mockResolvedValueOnce(
        insight(
          { summary: 'Material insuficiente para analisar o perfil.' },
          { hasEnoughMaterial: false, missingContext: ['cole 3 legendas recentes'], niche: '', audience: '', toneOfVoice: '' },
        ),
      );
      await expect(
        build().create(USER, { kind: 'IMAGE' as MediaKind, url: 'https://exemplo.com.br' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(store.jobs.size).toBe(0);
    });

    it('asks which network the video is about before queueing it', async () => {
      await expect(
        build().create(USER, { kind: 'VIDEO' as MediaKind, url: 'https://exemplo.com.br' }),
      ).rejects.toThrow(expect.objectContaining({ message: expect.anything() }));
      expect(provider.startVideo).not.toHaveBeenCalled();
      expect(store.jobs.size).toBe(0);
    });

    it('explains in the error why the video needs a network', async () => {
      await build()
        .create(USER, { kind: 'VIDEO' as MediaKind, url: 'https://exemplo.com.br' })
        .catch((error: BadRequestException) => {
          expect(JSON.stringify(error.getResponse())).toContain(VIDEO_NEEDS_LINK_MESSAGE);
        });
      expect.assertions(1);
    });

    it('enqueues the render for a video and remembers it on the job', async () => {
      const view = await build().create(USER, {
        kind: 'VIDEO' as MediaKind,
        linkId: LINK,
        url: 'https://exemplo.com.br',
      });
      expect(provider.startVideo).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER, linkId: LINK, analysis: expect.objectContaining({ niche: 'confeitaria artesanal' }) }),
      );
      expect(view.status).toBe('QUEUED');
      expect(store.jobs.get(view.id)?.providerJobId).toBe('render-1');
      expect(store.used.get(USER) ?? 0).toBe(0);
    });

    it('rejects an insight that belongs to another user', async () => {
      await expect(
        build().create(OTHER_USER, { kind: 'IMAGE' as MediaKind, insightId: 'insight-1' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('delivery accounting', () => {
    it('counts the generation only when the asset exists', async () => {
      const row = job({ id: 'job-1' });
      store.jobs.set(row.id, row);
      const result = await build().deliver(row, file());
      expect(result?.status).toBe('COMPLETED');
      expect(store.jobs.get('job-1')?.assetId).toBe('asset-1');
      expect(store.jobs.get('job-1')?.countedAt).toBeInstanceOf(Date);
      expect(store.used.get(USER)).toBe(1);
      expect(storage.put).toHaveBeenCalledOnce();
    });

    it('does not count the same request twice when it is reprocessed', async () => {
      const row = job({ id: 'job-1' });
      store.jobs.set(row.id, row);
      const service = build();
      await service.deliver(row, file());
      const again = await service.deliver(row, file());
      expect(store.used.get(USER)).toBe(1);
      expect(again?.status).toBe('COMPLETED');
      expect(storage.delete).toHaveBeenCalledOnce();
    });

    it('keeps the limit at five under concurrent deliveries', async () => {
      const rows = Array.from({ length: 7 }, (_, index) => job({ id: `job-${index + 1}`, idempotencyKey: `key-${index}` }));
      for (const row of rows) store.jobs.set(row.id, row);
      const service = build();
      await Promise.all(rows.map((row) => service.deliver(row, file())));
      expect(store.used.get(USER)).toBe(MAX_AI_GENERATIONS);
      const completed = [...store.jobs.values()].filter((row) => row.status === 'COMPLETED');
      const failed = [...store.jobs.values()].filter((row) => row.status === 'FAILED');
      expect(completed).toHaveLength(MAX_AI_GENERATIONS);
      expect(failed).toHaveLength(2);
      expect(completed.every((row) => row.countedAt !== null)).toBe(true);
      expect(failed.every((row) => row.countedAt === null)).toBe(true);
    });

    it('never counts past the limit even when the quota was already spent', async () => {
      store.used.set(USER, MAX_AI_GENERATIONS);
      const row = job({ id: 'job-1' });
      store.jobs.set(row.id, row);
      const result = await build().deliver(row, file());
      expect(result?.status).toBe('FAILED');
      expect(store.used.get(USER)).toBe(MAX_AI_GENERATIONS);
      expect(store.jobs.get('job-1')?.countedAt).toBeNull();
      expect(storage.delete).toHaveBeenCalledOnce();
    });
  });

  describe('failure handling', () => {
    it('requeues with backoff without consuming a generation', async () => {
      const row = job({ id: 'job-1', attempts: 1 });
      store.jobs.set(row.id, row);
      const result = await build().fail(row.id, 'o provedor caiu');
      expect(result?.status).toBe('QUEUED');
      expect(result?.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + RETRY_BASE_MS - 1000);
      expect(store.used.get(USER) ?? 0).toBe(0);
    });

    it('gives up after the last attempt without consuming a generation', async () => {
      const row = job({ id: 'job-1', attempts: MAX_GENERATION_ATTEMPTS });
      store.jobs.set(row.id, row);
      const result = await build().fail(row.id, 'o provedor recusou');
      expect(result?.status).toBe('FAILED');
      expect(result?.countedAt).toBeNull();
      expect(store.used.get(USER) ?? 0).toBe(0);
    });

    it('does not consume a generation when the render reports a failure', async () => {
      provider.status.mockResolvedValue({ state: 'FAILED', fileRef: null, error: 'o roteiro sumiu' });
      const row = job({ id: 'job-1', kind: 'VIDEO' as MediaKind, providerJobId: 'render-1', attempts: MAX_GENERATION_ATTEMPTS });
      store.jobs.set(row.id, row);
      const result = await build().process(row);
      expect(result?.status).toBe('FAILED');
      expect(result?.error).toContain('o roteiro sumiu');
      expect(store.used.get(USER) ?? 0).toBe(0);
      expect(storage.put).not.toHaveBeenCalled();
    });

    it('fails a video job that lost its render instead of guessing one', async () => {
      const row = job({ id: 'job-1', kind: 'VIDEO' as MediaKind, providerJobId: null, attempts: MAX_GENERATION_ATTEMPTS });
      store.jobs.set(row.id, row);
      const result = await build().process(row);
      expect(result?.status).toBe('FAILED');
      expect(result?.error).toContain(VIDEO_WITHOUT_RENDER);
      expect(provider.status).not.toHaveBeenCalled();
    });

    it('does not consume a generation when the composition is not the expected media type', async () => {
      provider.composeImage.mockResolvedValue(file({ contentType: 'text/html', extension: 'html' }));
      const row = job({ id: 'job-1', attempts: MAX_GENERATION_ATTEMPTS });
      store.jobs.set(row.id, row);
      const result = await build().process(row);
      expect(result?.status).toBe('FAILED');
      expect(store.used.get(USER) ?? 0).toBe(0);
      expect(storage.put).not.toHaveBeenCalled();
    });

    it('turns a renderer error into an observable state on the job', async () => {
      provider.composeImage.mockRejectedValue(new MediaProviderException('claude-composition', 'rasterizacao', 'libvips caiu'));
      const row = job({ id: 'job-1', attempts: MAX_GENERATION_ATTEMPTS });
      store.jobs.set(row.id, row);
      const result = await build().process(row);
      expect(result?.status).toBe('FAILED');
      expect(store.jobs.get('job-1')?.error).toContain('libvips caiu');
      expect(store.jobs.get('job-1')?.countedAt ?? null).toBeNull();
    });

    it('spaces the retries exponentially', () => {
      expect(retryDelayMs(1)).toBe(RETRY_BASE_MS);
      expect(retryDelayMs(2)).toBe(RETRY_BASE_MS * 2);
      expect(retryDelayMs(3)).toBe(RETRY_BASE_MS * 4);
    });
  });

  describe('cancel', () => {
    it('cancels without consuming a generation and tells the provider', async () => {
      const row = job({ id: 'job-1', status: 'PROCESSING' as GenerationStatus, providerJobId: 'pred-1' });
      store.jobs.set(row.id, row);
      const result = await build().cancel(USER, row.id);
      expect(result.status).toBe('CANCELED');
      expect(result.countedAt).toBeNull();
      expect(store.used.get(USER) ?? 0).toBe(0);
      expect(provider.cancel).toHaveBeenCalledWith('pred-1');
    });

    it('leaves a delivered generation untouched', async () => {
      const row = job({ id: 'job-1', status: 'COMPLETED' as GenerationStatus, countedAt: NOW });
      store.jobs.set(row.id, row);
      store.used.set(USER, 1);
      const result = await build().cancel(USER, row.id);
      expect(result.status).toBe('COMPLETED');
      expect(store.used.get(USER)).toBe(1);
      expect(provider.cancel).not.toHaveBeenCalled();
    });

    it('stops a canceled job from being delivered later', async () => {
      const row = job({ id: 'job-1', status: 'CANCELED' as GenerationStatus, canceledAt: NOW });
      store.jobs.set(row.id, row);
      const result = await build().fail(row.id, 'late failure');
      expect(result?.status).toBe('CANCELED');
      expect(store.used.get(USER) ?? 0).toBe(0);
    });

    it('does not count a generation canceled while the worker was still downloading it', async () => {
      const inflight = job({ id: 'job-1', status: 'PROCESSING' as GenerationStatus, providerJobId: 'pred-1' });
      store.jobs.set(inflight.id, inflight);
      const service = build();
      await service.cancel(USER, inflight.id);

      const result = await service.deliver(inflight, file());

      expect(store.used.get(USER) ?? 0).toBe(0);
      expect(store.jobs.get('job-1')?.status).toBe('CANCELED');
      expect(store.jobs.get('job-1')?.countedAt).toBeNull();
      expect(store.jobs.get('job-1')?.assetId ?? null).toBeNull();
      expect(result?.status).toBe('CANCELED');
      expect(storage.delete).toHaveBeenCalledOnce();
    });

    it('keeps the asset out of the gallery when the delivery lands on a canceled job', async () => {
      const row = job({ id: 'job-1', status: 'CANCELED' as GenerationStatus, canceledAt: NOW });
      store.jobs.set(row.id, row);
      await build().deliver(row, file());
      expect(store.assets.size).toBe(0);
    });
  });

  describe('failure messages handed to the client', () => {
    it('keeps a plain reason readable', () => {
      expect(publicFailureReason('o provedor recusou o prompt')).toBe('o provedor recusou o prompt');
    });

    it('never leaks a provider endpoint or a signed file url', () => {
      const reason = publicFailureReason(
        'A composição de claude-composition falhou em download: o bucket respondeu 403 em https://bucket.exemplo/renders/a.mp4?token=r8_segredo',
      );
      expect(reason).not.toContain('https://');
      expect(reason).not.toContain('r8_segredo');
      expect(reason).toContain(REDACTED_DETAIL);
    });

    it('never leaks an absolute path or a storage key', () => {
      const windows = publicFailureReason(String.raw`EACCES: permission denied, open 'C:\srv\loopgate\uploads\users\u\image\a.webp'`);
      expect(windows).not.toContain('C:');
      expect(windows).not.toContain('uploads');
      const key = publicFailureReason('falha ao gravar users/11111111-1111-4111-8111-111111111111/image/abc.webp');
      expect(key).not.toContain('users/');
    });

    it('never leaks a stack trace', () => {
      const stack = [
        'Error: boom',
        '    at Object.<anonymous> (/srv/app/dist/main.js:12:9)',
        '    at run (/srv/app/node_modules/x.js:1:1)',
      ].join('\n');
      const reason = publicFailureReason(stack);
      expect(reason).not.toContain('\n');
      expect(reason).not.toContain('node_modules');
    });

    it('falls back to a generic reason when nothing survives the redaction', () => {
      expect(publicFailureReason('https://bucket.exemplo/renders/abc/meta.mp4')).toBe(GENERIC_FAILURE_MESSAGE);
      expect(publicFailureReason('   ')).toBe(GENERIC_FAILURE_MESSAGE);
      expect(publicFailureReason(undefined)).toBe(GENERIC_FAILURE_MESSAGE);
    });

    it('caps the reason length', () => {
      expect(publicFailureReason('a'.repeat(900)).length).toBeLessThanOrEqual(MAX_FAILURE_REASON_CHARS);
    });

    it('stores only the sanitized reason on the job', async () => {
      const row = job({ id: 'job-1', attempts: 1 });
      store.jobs.set(row.id, row);
      const result = await build().fail(row.id, 'falhou em https://bucket.exemplo/renders/abc/meta.mp4: timeout');
      expect(result?.error).not.toContain('https://');
      expect(store.jobs.get('job-1')?.error).not.toContain('bucket.exemplo');
    });

    it('stores only the sanitized reason when it gives up', async () => {
      const row = job({ id: 'job-1', attempts: MAX_GENERATION_ATTEMPTS });
      store.jobs.set(row.id, row);
      const result = await build().fail(row.id, String.raw`ENOENT: no such file, open 'C:\srv\uploads\a.webp'`);
      expect(result?.status).toBe('FAILED');
      expect(result?.error).not.toContain('C:');
    });
  });

  describe('isolation between users', () => {
    it('hides a generation that belongs to another user', async () => {
      store.jobs.set('job-1', job({ id: 'job-1' }));
      await expect(build().get(OTHER_USER, 'job-1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses to cancel a generation that belongs to another user', async () => {
      store.jobs.set('job-1', job({ id: 'job-1', status: 'PROCESSING' as GenerationStatus }));
      await expect(build().cancel(OTHER_USER, 'job-1')).rejects.toBeInstanceOf(NotFoundException);
      expect(store.jobs.get('job-1')?.status).toBe('PROCESSING');
    });

    it('lists only the generations of the signed-in user', async () => {
      store.jobs.set('job-1', job({ id: 'job-1' }));
      store.jobs.set('job-2', job({ id: 'job-2', userId: OTHER_USER, idempotencyKey: 'key-2' }));
      const listed = await build().list(USER);
      expect(listed.items.map((item) => item.id)).toEqual(['job-1']);
    });

    it('filters by user when claiming is not involved', async () => {
      store.jobs.set('job-1', job({ id: 'job-1', userId: OTHER_USER }));
      await expect(build().get(USER, 'job-1')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.generationJob.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'job-1', userId: USER } }),
      );
    });
  });

  describe('video jobs riding the render queue', () => {
    it('follows the render until it is ready and stores the mp4 as the asset', async () => {
      const row = job({ id: 'job-1', kind: 'VIDEO' as MediaKind, providerJobId: 'render-1' });
      store.jobs.set(row.id, row);
      provider.status
        .mockResolvedValueOnce({ state: 'PENDING', fileRef: null, error: null })
        .mockResolvedValueOnce({ state: 'RUNNING', fileRef: null, error: null })
        .mockResolvedValueOnce({ state: 'SUCCEEDED', fileRef: 'render-1', error: null });

      const result = await build().process(row);

      expect(provider.status).toHaveBeenCalledTimes(3);
      expect(provider.download).toHaveBeenCalledWith('render-1', 'VIDEO');
      expect(result?.status).toBe('COMPLETED');
      const asset = [...store.assets.values()][0]!;
      expect(asset.mimeType).toBe('video/mp4');
      expect(asset.durationMs).toBe(15_000);
      expect(asset.source).toBe('AI');
      expect(store.used.get(USER)).toBe(1);
    });

    it('stops following the render when the user cancels in the middle', async () => {
      const row = job({ id: 'job-1', kind: 'VIDEO' as MediaKind, status: 'PROCESSING' as GenerationStatus, providerJobId: 'render-1' });
      store.jobs.set(row.id, row);
      const service = build();
      provider.status.mockImplementation(async () => {
        await service.cancel(USER, row.id);
        return { state: 'RUNNING', fileRef: null, error: null };
      });

      const result = await service.process(row);

      expect(result?.status).toBe('CANCELED');
      expect(provider.download).not.toHaveBeenCalled();
      expect(store.used.get(USER) ?? 0).toBe(0);
      expect(store.assets.size).toBe(0);
    });

    it('never asks the composer for pixels when the job is a video', async () => {
      const row = job({ id: 'job-1', kind: 'VIDEO' as MediaKind, providerJobId: 'render-1' });
      store.jobs.set(row.id, row);
      await build().process(row);
      expect(provider.composeImage).not.toHaveBeenCalled();
    });
  });

  describe('claim', () => {
    it('locks a single queued job with FOR UPDATE SKIP LOCKED', async () => {
      await build().claim('worker-1');
      const sql = prisma.$queryRaw.mock.calls[0]![0] as unknown as TemplateStringsArray;
      expect(sql.join(' ')).toContain('FOR UPDATE SKIP LOCKED');
      expect(sql.join(' ')).toContain('"canceledAt" IS NULL');
    });
  });
});
