import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_RENDER_ATTEMPTS, REAP_INTERVAL_MS, RETRY_BASE_MS, RendersService, STALE_LOCK_MS } from './renders.service.js';
import { scriptHash } from './render.hash.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { CreativeRender } from '../generated/prisma/client.js';
import {
  HYPE_MIN_SCENE_MS,
  normalizeStoredTrailer,
  trailerTotalMs,
  type TrailerScene,
  type TrailerScript,
} from '../trailers/trailer.schema.js';

const NOW = new Date('2026-12-22T12:00:00.000Z');
const LINK_ID = '11111111-1111-4111-8111-111111111111';

function script(overrides: Partial<TrailerScript> = {}): TrailerScript {
  return {
    mood: 'bold',
    palette: ['#0066FF', '#101010'],
    headline: 'Loja aberta',
    tagline: 'Entrega no mesmo dia',
    scenes: [
      { kind: 'title', text: 'Loja aberta', sub: null, items: null, value: null, emoji: null, durationMs: 5000 },
      { kind: 'cta', text: 'Ver mais', sub: null, items: null, value: null, emoji: null, durationMs: 10000 },
    ],
    hashtags: ['loja'],
    ...overrides,
  };
}

function scene(text: string, durationMs: number, kind: TrailerScene['kind'] = 'statement'): TrailerScene {
  return { kind, text, sub: null, items: null, value: null, emoji: null, durationMs };
}

function legacyScript(): TrailerScript {
  return script({
    mood: 'hype',
    scenes: [
      scene('Luis', 1100, 'title'),
      scene('no Instagram', 800),
      scene('Conteudo direto.', 900),
      scene('Voce encontra', 1300, 'list'),
      scene('novidades', 900, 'stat'),
      scene('Desenho interfaces todo dia.', 1200, 'quote'),
      scene('Sem enrolacao.', 750),
      scene('Abrir Instagram', 700, 'cta'),
    ],
  });
}

function render(overrides: Partial<CreativeRender> = {}): CreativeRender {
  return {
    id: 'render-1',
    linkId: LINK_ID,
    scriptHash: scriptHash(script()),
    format: '16:9',
    targetDurationMs: 15000,
    status: 'QUEUED',
    attempts: 0,
    nextAttemptAt: NOW,
    lockedAt: null,
    lockedBy: null,
    filePath: null,
    bytes: null,
    durationMs: null,
    width: null,
    height: null,
    youtubeVideoId: null,
    metaVideoId: null,
    error: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  } as CreativeRender;
}

type Fake = {
  creativeRender: {
    upsert: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
    findUnique: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
  };
  campaign: { findUnique: ReturnType<typeof vi.fn>; findFirst: ReturnType<typeof vi.fn> };
  linkTrailer: { findUnique: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
  link: { findUnique: ReturnType<typeof vi.fn> };
  $queryRaw: ReturnType<typeof vi.fn>;
};

describe('RendersService', () => {
  let prisma: Fake;
  let notifications: { push: ReturnType<typeof vi.fn> };

  const build = () => new RendersService(prisma as unknown as PrismaService, notifications as unknown as NotificationsService);

  beforeEach(() => {
    prisma = {
      creativeRender: {
        upsert: vi.fn(async () => render()),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<CreativeRender> }) =>
          render({ id: where.id, ...data }),
        ),
        updateMany: vi.fn(async () => ({ count: 0 })),
        findUnique: vi.fn(async () => null),
        findMany: vi.fn(async () => []),
      },
      campaign: { findUnique: vi.fn(async () => null), findFirst: vi.fn(async () => ({ id: 'camp-1' })) },
      linkTrailer: { findUnique: vi.fn(async () => null), update: vi.fn(async () => ({})) },
      link: { findUnique: vi.fn(async () => ({ label: 'Loja', profile: { userId: 'user-1' } })) },
      $queryRaw: vi.fn(async () => []),
    };
    notifications = { push: vi.fn(async () => undefined) };
  });

  describe('enqueue', () => {
    it('keys the row by link, script hash, format and duration', async () => {
      await build().enqueue(LINK_ID, script(), '16:9', 15000);

      expect(prisma.creativeRender.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            linkId_scriptHash_format_targetDurationMs: {
              linkId: LINK_ID,
              scriptHash: scriptHash(script()),
              format: '16:9',
              targetDurationMs: 15000,
            },
          },
          update: {},
        }),
      );
    });

    it('reuses a finished render instead of queueing a second one', async () => {
      prisma.creativeRender.upsert.mockResolvedValue(
        render({ status: 'READY', filePath: '/renders/a.mp4', youtubeVideoId: 'yt-1' }),
      );

      const first = await build().enqueue(LINK_ID, script(), '16:9', 15000);
      const second = await build().enqueue(LINK_ID, script(), '16:9', 15000);

      expect(first.youtubeVideoId).toBe('yt-1');
      expect(second.filePath).toBe('/renders/a.mp4');
      expect(prisma.creativeRender.update).not.toHaveBeenCalled();
    });

    it('asks for a different row when the script changed', async () => {
      const service = build();
      await service.enqueue(LINK_ID, script(), '16:9', 15000);
      await service.enqueue(LINK_ID, script({ headline: 'Loja fechada' }), '16:9', 15000);

      const [a, b] = prisma.creativeRender.upsert.mock.calls.map(
        (call) => call[0].where.linkId_scriptHash_format_targetDurationMs.scriptHash as string,
      );
      expect(a).not.toBe(b);
    });

    it('asks for a different row per format and per duration', async () => {
      const service = build();
      await service.enqueue(LINK_ID, script(), '16:9', 15000);
      await service.enqueue(LINK_ID, script(), '9:16', 15000);
      await service.enqueue(LINK_ID, script(), '16:9', 6000);

      const keys = prisma.creativeRender.upsert.mock.calls.map((call) =>
        JSON.stringify(call[0].where.linkId_scriptHash_format_targetDurationMs),
      );
      expect(new Set(keys).size).toBe(3);
    });

    it('puts a previously failed render back in the queue with a clean slate', async () => {
      prisma.creativeRender.upsert.mockResolvedValue(render({ status: 'FAILED', attempts: 3, error: 'ffmpeg died' }));

      await build().enqueue(LINK_ID, script(), '16:9', 15000);

      expect(prisma.creativeRender.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: 'QUEUED', attempts: 0, lockedAt: null, lockedBy: null, error: null }),
        }),
      );
    });
  });

  describe('claim', () => {
    it('locks one row with FOR UPDATE SKIP LOCKED and stamps the worker', async () => {
      prisma.$queryRaw.mockResolvedValue([render({ status: 'RENDERING', attempts: 1, lockedBy: 'worker-a' })]);

      const claimed = await build().claim('worker-a');

      expect(claimed?.lockedBy).toBe('worker-a');
      const sql = (prisma.$queryRaw.mock.calls[0][0] as TemplateStringsArray).join('?');
      expect(sql).toContain('FOR UPDATE SKIP LOCKED');
      expect(sql).toContain('LIMIT 1');
      expect(sql).toContain('"status" = \'QUEUED\'::"CreativeRenderStatus"');
      expect(sql).toContain('"nextAttemptAt" <= now()');
      expect(sql).toContain('ORDER BY "createdAt"');
      expect(sql).toContain('RETURNING *');
      expect(prisma.$queryRaw.mock.calls[0][1]).toBe('worker-a');
    });

    it('hands the same row to only one of two workers racing for it', async () => {
      const queue = [render({ id: 'render-a' }), render({ id: 'render-b' })];
      prisma.$queryRaw.mockImplementation(async (_sql: TemplateStringsArray, workerId: string) => {
        const taken = queue.shift();
        if (!taken) return [];
        return [{ ...taken, status: 'RENDERING', attempts: taken.attempts + 1, lockedBy: workerId, lockedAt: new Date() }];
      });
      const service = build();

      const [a, b, c] = await Promise.all([service.claim('worker-a'), service.claim('worker-b'), service.claim('worker-c')]);

      expect([a?.id, b?.id].sort()).toEqual(['render-a', 'render-b']);
      expect(a?.id).not.toBe(b?.id);
      expect(a?.lockedBy).toBe('worker-a');
      expect(b?.lockedBy).toBe('worker-b');
      expect(c).toBeNull();
    });

    it('returns null when nothing is due', async () => {
      expect(await build().claim('worker-a')).toBeNull();
    });
  });

  describe('complete', () => {
    it('stores the file and tells the advertiser', async () => {
      prisma.creativeRender.update.mockResolvedValue(
        render({ status: 'READY', filePath: '/renders/a.mp4', bytes: 1024, durationMs: 15000, width: 1920, height: 1080 }),
      );

      await build().complete('render-1', {
        filePath: '/renders/a.mp4',
        bytes: 1024,
        durationMs: 15000,
        width: 1920,
        height: 1080,
        youtubeVideoId: 'yt-1',
      });

      expect(prisma.creativeRender.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'render-1' },
          data: expect.objectContaining({ status: 'READY', filePath: '/renders/a.mp4', youtubeVideoId: 'yt-1', lockedBy: null }),
        }),
      );
      expect(notifications.push).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          type: 'CAMPAIGN_VIDEO_READY',
          titleKey: 'notify.campaignVideoReady.title',
          bodyKey: 'notify.campaignVideoReady.body',
          campaignId: 'camp-1',
        }),
      );
    });

    it('leaves an existing upload id untouched when the worker did not send one', async () => {
      await build().complete('render-1', {
        filePath: '/renders/a.mp4',
        bytes: 1024,
        durationMs: 15000,
        width: 1920,
        height: 1080,
      });

      const data = prisma.creativeRender.update.mock.calls[0][0].data as Record<string, unknown>;
      expect(data.youtubeVideoId).toBeUndefined();
      expect(data.metaVideoId).toBeUndefined();
    });
  });

  describe('fail', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(NOW);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('backs off exponentially between attempts', async () => {
      const service = build();
      const delays: number[] = [];
      for (const attempts of [1, 2]) {
        prisma.creativeRender.findUnique.mockResolvedValue({ id: 'render-1', attempts });
        await service.fail('render-1', 'chromium crashed');
        const data = prisma.creativeRender.update.mock.lastCall![0].data as { nextAttemptAt: Date; status: string };
        expect(data.status).toBe('QUEUED');
        delays.push(data.nextAttemptAt.getTime() - NOW.getTime());
      }

      expect(delays).toEqual([RETRY_BASE_MS, RETRY_BASE_MS * 2]);
      expect(notifications.push).not.toHaveBeenCalled();
    });

    it('gives up and notifies after the third attempt', async () => {
      prisma.creativeRender.findUnique.mockResolvedValue({ id: 'render-1', attempts: MAX_RENDER_ATTEMPTS });
      prisma.creativeRender.update.mockResolvedValue(render({ status: 'FAILED', attempts: MAX_RENDER_ATTEMPTS }));

      await build().fail('render-1', 'ffmpeg died');

      expect(prisma.creativeRender.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED', error: 'ffmpeg died' }) }),
      );
      expect(notifications.push).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'CAMPAIGN_VIDEO_FAILED',
          titleKey: 'notify.campaignVideoFailed.title',
          params: expect.objectContaining({ reason: 'ffmpeg died' }),
        }),
      );
    });

    it('ignores an id that no longer exists', async () => {
      expect(await build().fail('ghost', 'boom')).toBeNull();
      expect(prisma.creativeRender.update).not.toHaveBeenCalled();
    });
  });

  describe('reap', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(NOW);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('looks only at rows locked for more than ten minutes', async () => {
      await build().reap();

      expect(prisma.creativeRender.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { status: 'RENDERING', lockedAt: { lt: new Date(NOW.getTime() - STALE_LOCK_MS) } },
        }),
      );
      expect(STALE_LOCK_MS).toBe(600_000);
    });

    it('requeues a render whose worker died mid-flight', async () => {
      prisma.creativeRender.findMany.mockResolvedValue([{ id: 'render-a', attempts: 1 }]);

      const report = await build().reap();

      expect(report).toEqual({ requeued: 1, failed: 0 });
      expect(prisma.creativeRender.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['render-a'] }, status: 'RENDERING' },
        data: expect.objectContaining({ status: 'QUEUED', lockedAt: null, lockedBy: null }),
      });
      expect(notifications.push).not.toHaveBeenCalled();
    });

    it('gives up on a stuck render that already burned every attempt', async () => {
      prisma.creativeRender.findMany.mockResolvedValue([{ id: 'render-a', attempts: MAX_RENDER_ATTEMPTS }]);
      prisma.creativeRender.update.mockResolvedValue(render({ status: 'FAILED', attempts: MAX_RENDER_ATTEMPTS }));

      const report = await build().reap();

      expect(report).toEqual({ requeued: 0, failed: 1 });
      expect(prisma.creativeRender.updateMany).not.toHaveBeenCalled();
      expect(notifications.push).toHaveBeenCalledWith(expect.objectContaining({ type: 'CAMPAIGN_VIDEO_FAILED' }));
    });

    it('does nothing when every lock is fresh', async () => {
      expect(await build().reap()).toEqual({ requeued: 0, failed: 0 });
      expect(prisma.creativeRender.updateMany).not.toHaveBeenCalled();
    });

    it('runs on a timer after boot and stops with the module', async () => {
      const service = build();
      service.onModuleInit();

      await vi.advanceTimersByTimeAsync(5_000);
      expect(prisma.creativeRender.findMany).toHaveBeenCalledOnce();

      await vi.advanceTimersByTimeAsync(REAP_INTERVAL_MS);
      expect(prisma.creativeRender.findMany).toHaveBeenCalledTimes(2);

      service.onModuleDestroy();
      await vi.advanceTimersByTimeAsync(5 * REAP_INTERVAL_MS);
      expect(prisma.creativeRender.findMany).toHaveBeenCalledTimes(2);
    });

    it('keeps polling after a sweep blows up', async () => {
      prisma.creativeRender.findMany.mockRejectedValueOnce(new Error('connection reset'));
      const service = build();
      service.onModuleInit();

      await vi.advanceTimersByTimeAsync(5_000);
      await vi.advanceTimersByTimeAsync(REAP_INTERVAL_MS);

      expect(prisma.creativeRender.findMany).toHaveBeenCalledTimes(2);
      service.onModuleDestroy();
    });
  });

  describe('enqueueForCampaign', () => {
    it('queues one render per active channel format', async () => {
      prisma.campaign.findUnique.mockResolvedValue({
        videoLinkId: LINK_ID,
        channels: [
          { channel: 'YOUTUBE', active: true },
          { channel: 'GOOGLE_ADS', active: true },
          { channel: 'INSTAGRAM', active: true },
          { channel: 'FACEBOOK', active: false },
        ],
      });
      prisma.linkTrailer.findUnique.mockResolvedValue({ script: script() });

      const rows = await build().enqueueForCampaign('camp-1');

      expect(rows).toHaveLength(2);
      const formats = prisma.creativeRender.upsert.mock.calls.map(
        (call) => call[0].where.linkId_scriptHash_format_targetDurationMs.format as string,
      );
      expect(formats).toEqual(['16:9', '9:16']);
    });

    it('derives the target duration from the script total', async () => {
      prisma.campaign.findUnique.mockResolvedValue({ videoLinkId: LINK_ID, channels: [] });
      prisma.linkTrailer.findUnique.mockResolvedValue({ script: script() });

      await build().enqueueForCampaign('camp-1');

      expect(prisma.creativeRender.upsert.mock.calls[0][0].where.linkId_scriptHash_format_targetDurationMs).toMatchObject({
        format: '16:9',
        targetDurationMs: 15000,
      });
    });

    it('queues nothing when the campaign has no video link', async () => {
      prisma.campaign.findUnique.mockResolvedValue({ videoLinkId: null, channels: [] });

      expect(await build().enqueueForCampaign('camp-1')).toEqual([]);
      expect(prisma.creativeRender.upsert).not.toHaveBeenCalled();
    });

    it('queues nothing when the trailer script is missing or malformed', async () => {
      prisma.campaign.findUnique.mockResolvedValue({ videoLinkId: LINK_ID, channels: [] });
      prisma.linkTrailer.findUnique.mockResolvedValue({ script: { mood: 'bold' } });

      expect(await build().enqueueForCampaign('camp-1')).toEqual([]);
      expect(prisma.creativeRender.upsert).not.toHaveBeenCalled();
    });

    it('normalizes and persists a legacy script that misses every eligibility bucket', async () => {
      const legacy = legacyScript();
      expect(trailerTotalMs(legacy)).toBe(7650);
      prisma.campaign.findUnique.mockResolvedValue({ videoLinkId: LINK_ID, channels: [{ channel: 'YOUTUBE', active: true }] });
      prisma.linkTrailer.findUnique.mockResolvedValue({ script: legacy });

      await build().enqueueForCampaign('camp-1');

      const normalized = normalizeStoredTrailer(legacy);
      expect(trailerTotalMs(normalized)).toBe(15000);
      expect(prisma.linkTrailer.update).toHaveBeenCalledWith({
        where: { linkId: LINK_ID },
        data: { script: normalized },
      });
      expect(prisma.creativeRender.upsert.mock.calls[0][0].where.linkId_scriptHash_format_targetDurationMs).toMatchObject({
        scriptHash: scriptHash(normalized),
        targetDurationMs: 15000,
      });
      expect(normalized.scenes).toHaveLength(8);
      expect(Math.min(...normalized.scenes.map((s) => s.durationMs))).toBeGreaterThanOrEqual(HYPE_MIN_SCENE_MS);
    });

    it('leaves an already normalized script untouched in the database', async () => {
      const normalized = normalizeStoredTrailer(legacyScript());
      prisma.campaign.findUnique.mockResolvedValue({ videoLinkId: LINK_ID, channels: [{ channel: 'YOUTUBE', active: true }] });
      prisma.linkTrailer.findUnique.mockResolvedValue({ script: normalized });

      await build().enqueueForCampaign('camp-1');

      expect(prisma.linkTrailer.update).not.toHaveBeenCalled();
      expect(prisma.creativeRender.upsert.mock.calls[0][0].where.linkId_scriptHash_format_targetDurationMs).toMatchObject({
        scriptHash: scriptHash(normalized),
        targetDurationMs: 15000,
      });
    });

    it('hashes exactly what it wrote back, so the worker recheck still matches', async () => {
      prisma.campaign.findUnique.mockResolvedValue({ videoLinkId: LINK_ID, channels: [{ channel: 'YOUTUBE', active: true }] });
      prisma.linkTrailer.findUnique.mockResolvedValue({ script: legacyScript() });

      await build().enqueueForCampaign('camp-1');

      const persisted = prisma.linkTrailer.update.mock.calls[0][0].data.script as TrailerScript;
      const queued = prisma.creativeRender.upsert.mock.calls[0][0].where.linkId_scriptHash_format_targetDurationMs
        .scriptHash as string;
      expect(scriptHash(persisted)).toBe(queued);
    });

    it('re-enqueues the same row after the legacy script was healed', async () => {
      prisma.campaign.findUnique.mockResolvedValue({ videoLinkId: LINK_ID, channels: [{ channel: 'YOUTUBE', active: true }] });
      prisma.linkTrailer.findUnique.mockResolvedValueOnce({ script: legacyScript() });
      const service = build();
      await service.enqueueForCampaign('camp-1');

      const healed = prisma.linkTrailer.update.mock.calls[0][0].data.script as TrailerScript;
      prisma.linkTrailer.findUnique.mockResolvedValue({ script: healed });
      await service.enqueueForCampaign('camp-1');

      const keys = prisma.creativeRender.upsert.mock.calls.map((call) =>
        JSON.stringify(call[0].where.linkId_scriptHash_format_targetDurationMs),
      );
      expect(new Set(keys).size).toBe(1);
      expect(prisma.linkTrailer.update).toHaveBeenCalledTimes(1);
    });

    it('is idempotent across re-approvals of the same campaign', async () => {
      prisma.campaign.findUnique.mockResolvedValue({ videoLinkId: LINK_ID, channels: [{ channel: 'YOUTUBE', active: true }] });
      prisma.linkTrailer.findUnique.mockResolvedValue({ script: script() });
      prisma.creativeRender.upsert.mockResolvedValue(render({ status: 'READY', filePath: '/renders/a.mp4', youtubeVideoId: 'yt-1' }));
      const service = build();

      const first = await service.enqueueForCampaign('camp-1');
      const second = await service.enqueueForCampaign('camp-1');

      const keys = prisma.creativeRender.upsert.mock.calls.map((call) =>
        JSON.stringify(call[0].where.linkId_scriptHash_format_targetDurationMs),
      );
      expect(new Set(keys).size).toBe(1);
      expect(first[0]!.youtubeVideoId).toBe('yt-1');
      expect(second[0]!.youtubeVideoId).toBe('yt-1');
      expect(prisma.creativeRender.update).not.toHaveBeenCalled();
    });
  });
});
