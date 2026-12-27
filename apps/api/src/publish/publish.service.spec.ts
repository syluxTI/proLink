import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { MetaGraphClient } from '../meta/meta.client.js';
import { MetaService } from '../meta/meta.service.js';
import { MetaNotConfiguredException } from '../meta/meta.errors.js';
import { loadMetaConfig } from '../meta/meta.config.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { StorageService } from '../storage/storage.types.js';
import type { AppEnv } from '../config/env.js';
import { loadPublishConfig, type PublishConfig } from './publish.config.js';
import { PublishException } from './publish.errors.js';
import { PublishService } from './publish.service.js';
import type { YouTubeClient } from './youtube.client.js';

const RENDER_ID = '33333333-3333-4333-8333-333333333333';
const LINK_ID = '11111111-1111-4111-8111-111111111111';
const FILE_PATH = `renders/${RENDER_ID}/meta.mp4`;

const metaBlocked = {
  META_AD_ACCOUNT_ID: 'act_1195865832836804',
  META_PAGE_ID: '1530698340127263',
} as NodeJS.ProcessEnv;

const metaLive = { ...metaBlocked, META_SYSTEM_USER_TOKEN: 'EAA-system-user-token' } as NodeJS.ProcessEnv;

let uploadsDir = '';

type PrismaFake = {
  creativeRender: {
    findUnique: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
  };
};

type YouTubeFake = {
  readiness: { ready: boolean; missing: string[]; channelId?: string };
  assertReady: ReturnType<typeof vi.fn>;
  upload: ReturnType<typeof vi.fn>;
};

type MetaFake = {
  status: ReturnType<typeof vi.fn>;
  uploadVideo: ReturnType<typeof vi.fn>;
  videoStatus: ReturnType<typeof vi.fn>;
};

type StorageFake = {
  driver: 'local' | 's3';
  exists: ReturnType<typeof vi.fn>;
  get: ReturnType<typeof vi.fn>;
  publicUrl: ReturnType<typeof vi.fn>;
};

function diskStorage(): StorageFake {
  return {
    driver: 'local',
    exists: vi.fn(async () => true),
    get: vi.fn(),
    publicUrl: vi.fn((key: string) => `/api/uploads/${key}`),
  };
}

function bucketStorage(bytes = 4096): StorageFake {
  return {
    driver: 's3',
    exists: vi.fn(async () => true),
    get: vi.fn(async (key: string) => ({
      body: Readable.from([Buffer.alloc(bytes, 7)]),
      contentType: 'video/mp4',
      bytes,
      key,
    })),
    publicUrl: vi.fn((key: string) => `https://bucket.loopgate.sylux.com.br/${key}`),
  };
}

function render(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: RENDER_ID,
    status: 'READY',
    format: '16:9',
    filePath: FILE_PATH,
    youtubeVideoId: null,
    metaVideoId: null,
    linkId: LINK_ID,
    link: {
      label: 'Loja aberta',
      url: 'https://loopgate.sylux.com.br/loja',
      platform: 'INSTAGRAM',
      trailer: {
        script: {
          mood: 'bold',
          palette: ['#0066FF', '#101010'],
          headline: 'Loja aberta hoje',
          tagline: 'Entrega no mesmo dia',
          scenes: [{ kind: 'title', text: 'Loja aberta', sub: null, items: null, value: null, emoji: null, media: null, mediaFit: null, durationMs: 5000 }],
          hashtags: ['loja', 'entrega'],
        },
      },
    },
    ...overrides,
  };
}

function prismaFake(row: Record<string, unknown> | null = render()): PrismaFake {
  return {
    creativeRender: {
      findUnique: vi.fn(async () => row),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
  };
}

function youtubeFake(): YouTubeFake {
  return {
    readiness: { ready: true, missing: [], channelId: 'UCMUUjLpkBFq8V5cohJNuUvw' },
    assertReady: vi.fn(),
    upload: vi.fn(async () => ({ videoId: 'yt-new-1', privacyStatus: 'unlisted', chunks: 2 })),
  };
}

function metaFake(): MetaFake {
  return {
    status: vi.fn(() => ({ ready: true, graphVersion: 'v27.0', missing: [], appSecretProof: false })),
    uploadVideo: vi.fn(async () => ({ id: 'meta-video-1' })),
    videoStatus: vi.fn(async () => ({ id: 'meta-video-1', ready: true, phase: 'ready', errors: [] })),
  };
}

function appEnv(publicUrl = 'https://loopgate.sylux.com.br'): AppEnv {
  return { uploadsDir, publicUrl, apiPrefix: 'api' } as unknown as AppEnv;
}

function publishConfig(): PublishConfig {
  return loadPublishConfig({
    META_VIDEO_POLL_MS: '500',
    META_VIDEO_POLL_MAX_MS: '1000',
    META_VIDEO_POLL_BUDGET_MS: '10000',
  } as NodeJS.ProcessEnv);
}

function service(
  prisma: PrismaFake,
  youtube: YouTubeFake,
  meta: MetaFake | MetaService,
  env: AppEnv = appEnv(),
  storage: StorageFake = diskStorage(),
): PublishService {
  return new PublishService(
    prisma as unknown as PrismaService,
    youtube as unknown as YouTubeClient,
    meta as unknown as MetaService,
    publishConfig(),
    env,
    storage as unknown as StorageService,
  );
}

beforeEach(async () => {
  uploadsDir = await mkdtemp(join(tmpdir(), 'publish-service-'));
  await mkdir(join(uploadsDir, 'renders', RENDER_ID), { recursive: true });
  await writeFile(join(uploadsDir, 'renders', RENDER_ID, 'meta.mp4'), Buffer.alloc(2048, 3));
  await writeFile(join(uploadsDir, 'renders', RENDER_ID, 'youtube.mp4'), Buffer.alloc(4096, 5));
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(uploadsDir, { recursive: true, force: true });
});

describe('PublishService no YouTube', () => {
  it('sobe o youtube.mp4 irmao do filePath e grava o id', async () => {
    const prisma = prismaFake();
    const youtube = youtubeFake();
    const result = await service(prisma, youtube, metaFake()).publishToYouTube(RENDER_ID);

    expect(result).toMatchObject({ videoId: 'yt-new-1', reused: false, platform: 'youtube' });
    expect(result.url).toBe('https://www.youtube.com/watch?v=yt-new-1');
    const input = youtube.upload.mock.calls[0]?.[0] as { filePath: string; bytes: number; title: string; tags: string[] };
    expect(input.filePath).toBe(join(uploadsDir, 'renders', RENDER_ID, 'youtube.mp4'));
    expect(input.bytes).toBe(4096);
    expect(input.title).toBe('Loja aberta hoje');
    expect(input.tags).toEqual(['loja', 'entrega']);
    expect(prisma.creativeRender.updateMany).toHaveBeenCalledWith({
      where: { id: RENDER_ID, youtubeVideoId: null },
      data: { youtubeVideoId: 'yt-new-1' },
    });
  });

  it('e idempotente: nao sobe de novo quando o youtubeVideoId ja existe', async () => {
    const prisma = prismaFake(render({ youtubeVideoId: 'yt-antigo' }));
    const youtube = youtubeFake();
    const result = await service(prisma, youtube, metaFake()).publishToYouTube(RENDER_ID);

    expect(result).toMatchObject({ videoId: 'yt-antigo', reused: true });
    expect(youtube.upload).not.toHaveBeenCalled();
    expect(prisma.creativeRender.updateMany).not.toHaveBeenCalled();
  });

  it('junta chamadas simultaneas do mesmo render em um unico upload', async () => {
    const prisma = prismaFake();
    const youtube = youtubeFake();
    const publish = service(prisma, youtube, metaFake());
    const [first, second] = await Promise.all([publish.publishToYouTube(RENDER_ID), publish.publishToYouTube(RENDER_ID)]);

    expect(first).toBe(second);
    expect(youtube.upload).toHaveBeenCalledTimes(1);
  });

  it('avisa quando outro publicador ganhou a corrida pela coluna', async () => {
    const prisma = prismaFake();
    prisma.creativeRender.updateMany.mockResolvedValue({ count: 0 });
    const result = await service(prisma, youtubeFake(), metaFake()).publishToYouTube(RENDER_ID);
    expect(result.videoId).toBe('yt-new-1');
  });

  it('recusa render que ainda nao ficou READY', async () => {
    const youtube = youtubeFake();
    const error = (await service(prismaFake(render({ status: 'RENDERING' })), youtube, metaFake())
      .publishToYouTube(RENDER_ID)
      .catch((caught: unknown) => caught)) as PublishException;

    expect(error).toBeInstanceOf(PublishException);
    expect(error.retryable).toBe(false);
    expect(error.getStatus()).toBe(409);
    expect(youtube.upload).not.toHaveBeenCalled();
  });

  it('recusa render inexistente', async () => {
    const error = (await service(prismaFake(null), youtubeFake(), metaFake())
      .publishToYouTube(RENDER_ID)
      .catch((caught: unknown) => caught)) as PublishException;
    expect(error.getStatus()).toBe(404);
    expect(error.retryable).toBe(false);
  });

  it('recusa quando o arquivo sumiu do disco', async () => {
    await rm(join(uploadsDir, 'renders', RENDER_ID, 'youtube.mp4'));
    const youtube = youtubeFake();
    const error = (await service(prismaFake(), youtube, metaFake())
      .publishToYouTube(RENDER_ID)
      .catch((caught: unknown) => caught)) as PublishException;

    expect(error.getStatus()).toBe(404);
    expect(error.retryable).toBe(false);
    expect(error.details.reason).toBe('fileMissing');
    expect(youtube.upload).not.toHaveBeenCalled();
  });
});

describe('PublishService na Meta', () => {
  it('degrada com mensagem de App Review e nao chama a Graph API sem token', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const meta = new MetaService(new MetaGraphClient(loadMetaConfig(metaBlocked)));
    const publish = service(prismaFake(), youtubeFake(), meta);

    const error = (await publish.publishToMeta(RENDER_ID).catch((caught: unknown) => caught)) as MetaNotConfiguredException;
    expect(error).toBeInstanceOf(MetaNotConfiguredException);
    expect(JSON.stringify(error.getResponse())).toContain('App Review');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('nao degrada quando o render ja tem metaVideoId, mesmo sem token', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const meta = new MetaService(new MetaGraphClient(loadMetaConfig(metaBlocked)));
    const result = await service(prismaFake(render({ metaVideoId: 'meta-antigo' })), youtubeFake(), meta).publishToMeta(RENDER_ID);

    expect(result).toMatchObject({ videoId: 'meta-antigo', reused: true, platform: 'meta' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('prefere file_url publico e faz poll ate ficar ready', async () => {
    const prisma = prismaFake();
    const meta = metaFake();
    const result = await service(prisma, youtubeFake(), meta).publishToMeta(RENDER_ID);

    expect(meta.uploadVideo).toHaveBeenCalledWith({
      name: 'Loja aberta hoje',
      fileUrl: `https://loopgate.sylux.com.br/api/uploads/renders/${RENDER_ID}/meta.mp4`,
    });
    expect(result).toMatchObject({ videoId: 'meta-video-1', reused: false, ready: true });
    expect(prisma.creativeRender.updateMany).toHaveBeenCalledWith({
      where: { id: RENDER_ID, metaVideoId: null },
      data: { metaVideoId: 'meta-video-1' },
    });
  });

  it('cai para upload direto quando o PUBLIC_URL nao e alcancavel de fora', async () => {
    const meta = metaFake();
    await service(prismaFake(), youtubeFake(), meta, appEnv('http://localhost:3000')).publishToMeta(RENDER_ID);

    expect(meta.uploadVideo).toHaveBeenCalledWith({
      name: 'Loja aberta hoje',
      filePath: join(uploadsDir, 'renders', RENDER_ID, 'meta.mp4'),
      fileName: 'meta.mp4',
      contentType: 'video/mp4',
    });
  });

  it('cai para upload direto quando a Meta recusa o file_url', async () => {
    const meta = metaFake();
    meta.uploadVideo.mockRejectedValueOnce(new Error('could not fetch file_url'));
    const result = await service(prismaFake(), youtubeFake(), meta).publishToMeta(RENDER_ID);

    expect(meta.uploadVideo).toHaveBeenCalledTimes(2);
    expect(meta.uploadVideo.mock.calls[1]?.[0]).toMatchObject({ fileName: 'meta.mp4' });
    expect(result.videoId).toBe('meta-video-1');
  });

  it('para o poll e reclama quando a Meta devolve erro de processamento', async () => {
    const meta = metaFake();
    meta.videoStatus.mockResolvedValue({ id: 'meta-video-1', ready: false, phase: 'error', errors: ['bitrate alto demais'] });
    const error = (await service(prismaFake(), youtubeFake(), meta)
      .publishToMeta(RENDER_ID)
      .catch((caught: unknown) => caught)) as PublishException;

    expect(error).toBeInstanceOf(PublishException);
    expect(error.retryable).toBe(false);
    expect(error.message).toContain('bitrate alto demais');
  });

  it('reporta o que esta liberado em cada plataforma', () => {
    const meta = new MetaService(new MetaGraphClient(loadMetaConfig(metaLive)));
    const status = service(prismaFake(), youtubeFake(), meta).status();
    expect(status.youtube.ready).toBe(true);
    expect(status.meta.ready).toBe(true);
  });
});

describe('PublishService com o bucket (STORAGE_DRIVER=s3)', () => {
  it('baixa o youtube.mp4 do bucket para um arquivo temporario, sobe e apaga a copia', async () => {
    const prisma = prismaFake();
    const youtube = youtubeFake();
    const storage = bucketStorage(8192);
    let seen = '';
    youtube.upload.mockImplementation(async (input: { filePath: string; bytes: number }) => {
      seen = input.filePath;
      expect(input.bytes).toBe(8192);
      expect(existsSync(input.filePath)).toBe(true);
      return { videoId: 'yt-new-1', privacyStatus: 'unlisted', chunks: 1 };
    });

    const result = await service(prismaFake(), youtube, metaFake(), appEnv(), storage).publishToYouTube(RENDER_ID);

    expect(result.videoId).toBe('yt-new-1');
    expect(storage.exists).toHaveBeenCalledWith(`renders/${RENDER_ID}/youtube.mp4`);
    expect(storage.get).toHaveBeenCalledWith(`renders/${RENDER_ID}/youtube.mp4`);
    expect(seen).not.toBe('');
    expect(existsSync(seen)).toBe(false);
    expect(prisma.creativeRender.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: { youtubeVideoId: 'yt-antigo' } }),
    );
  });

  it('apaga a copia temporaria tambem quando o upload para o YouTube falha', async () => {
    const youtube = youtubeFake();
    const storage = bucketStorage();
    let seen = '';
    youtube.upload.mockImplementation(async (input: { filePath: string }) => {
      seen = input.filePath;
      throw new Error('503 no meio do upload');
    });

    await service(prismaFake(), youtube, metaFake(), appEnv(), storage)
      .publishToYouTube(RENDER_ID)
      .catch(() => undefined);

    expect(seen).not.toBe('');
    expect(existsSync(seen)).toBe(false);
  });

  it('manda a Meta buscar o file_url publico do bucket, sem baixar o objeto', async () => {
    const meta = metaFake();
    const storage = bucketStorage();

    await service(prismaFake(), youtubeFake(), meta, appEnv(), storage).publishToMeta(RENDER_ID);

    expect(meta.uploadVideo).toHaveBeenCalledWith({
      name: 'Loja aberta hoje',
      fileUrl: `https://bucket.loopgate.sylux.com.br/renders/${RENDER_ID}/meta.mp4`,
    });
    expect(storage.get).not.toHaveBeenCalled();
  });

  it('baixa do bucket e manda multipart quando a Meta recusa o file_url', async () => {
    const meta = metaFake();
    const storage = bucketStorage(2048);
    meta.uploadVideo.mockRejectedValueOnce(new Error('could not fetch file_url'));

    const result = await service(prismaFake(), youtubeFake(), meta, appEnv(), storage).publishToMeta(RENDER_ID);

    expect(result.videoId).toBe('meta-video-1');
    expect(storage.get).toHaveBeenCalledWith(`renders/${RENDER_ID}/meta.mp4`);
    expect(meta.uploadVideo.mock.calls[1]?.[0]).toMatchObject({ fileName: 'meta.mp4', contentType: 'video/mp4' });
  });

  it('objeto ausente no bucket vira erro definitivo com motivo fileMissing, sem chamar a plataforma', async () => {
    const youtube = youtubeFake();
    const storage = bucketStorage();
    storage.exists.mockResolvedValue(false);

    const error = (await service(prismaFake(), youtube, metaFake(), appEnv(), storage)
      .publishToYouTube(RENDER_ID)
      .catch((caught: unknown) => caught)) as PublishException;

    expect(error).toBeInstanceOf(PublishException);
    expect(error.getStatus()).toBe(404);
    expect(error.retryable).toBe(false);
    expect(error.details.reason).toBe('fileMissing');
    expect(error.message).toContain('nao esta no bucket');
    expect(youtube.upload).not.toHaveBeenCalled();
    expect(storage.get).not.toHaveBeenCalled();
  });

  it('bucket fora do ar na consulta vira erro de gateway, nao arquivo ausente', async () => {
    const storage = bucketStorage();
    storage.exists.mockRejectedValue(new Error('connect ETIMEDOUT'));

    const error = (await service(prismaFake(), youtubeFake(), metaFake(), appEnv(), storage)
      .publishToYouTube(RENDER_ID)
      .catch((caught: unknown) => caught)) as PublishException;

    expect(error.getStatus()).toBe(502);
    expect(error.details.reason).toBe('storageUnavailable');
  });

  it('download que falha no meio vira fileMissing em vez de estourar erro cru', async () => {
    const storage = bucketStorage();
    storage.get.mockImplementation(async () => ({
      body: Readable.from(
        (function* fail(): Generator<Buffer> {
          throw new Error('stream fechou antes da hora');
        })(),
      ),
      contentType: 'video/mp4',
      bytes: null,
    }));

    const error = (await service(prismaFake(), youtubeFake(), metaFake(), appEnv(), storage)
      .publishToYouTube(RENDER_ID)
      .catch((caught: unknown) => caught)) as PublishException;

    expect(error).toBeInstanceOf(PublishException);
    expect(error.details.reason).toBe('fileMissing');
    expect(error.retryable).toBe(false);
  });
});
