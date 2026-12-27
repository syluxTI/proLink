import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MetaGraphClient } from '../meta/meta.client.js';
import { MetaService } from '../meta/meta.service.js';
import { MetaGraphException } from '../meta/meta.errors.js';
import { loadMetaConfig } from '../meta/meta.config.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { StorageService } from '../storage/storage.types.js';
import type { AppEnv } from '../config/env.js';
import { loadPublishConfig } from './publish.config.js';
import { PublishException } from './publish.errors.js';
import { PublishService } from './publish.service.js';
import type { YouTubeClient } from './youtube.client.js';

const RENDER_ID = '44444444-4444-4444-8444-444444444444';
const LINK_ID = '22222222-2222-4222-8222-222222222222';
const AD_ACCOUNT = 'act_1195865832836804';
const ADVIDEOS_VIDEO_URL = `https://graph-video.facebook.com/v27.0/${AD_ACCOUNT}/advideos`;
const ADVIDEOS_ANY_HOST = new RegExp(`^https://graph(-video)?\.facebook\.com/v27\.0/${AD_ACCOUNT}/advideos$`);
const VIDEO_ID = '120212345678901234';

const metaLive = {
  META_AD_ACCOUNT_ID: AD_ACCOUNT,
  META_PAGE_ID: '1530698340127263',
  META_SYSTEM_USER_TOKEN: 'EAAJ-system-user-token',
  META_MAX_RETRIES: '1',
  META_TIMEOUT_MS: '1000',
} as NodeJS.ProcessEnv;

let uploadsDir = '';

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } });
}

function oauthError(
  httpStatus: number,
  error: {
    message: string;
    code: number;
    error_subcode?: number;
    type?: string;
    error_user_title?: string;
    error_user_msg?: string;
  },
): Response {
  return json({ error: { type: 'OAuthException', fbtrace_id: 'A1bCdEfGhIjK', ...error } }, httpStatus);
}

function statusPayload(videoStatus: string, errors: { code?: number; message: string }[] = []): Response {
  return json({
    id: VIDEO_ID,
    status: {
      video_status: videoStatus,
      uploading_phase: { status: 'complete', bytes_transfered: 2048 },
      processing_phase: { status: videoStatus === 'ready' ? 'complete' : videoStatus },
      publishing_phase: { status: videoStatus === 'ready' ? 'complete' : 'not_started' },
      ...(errors.length > 0 ? { errors } : {}),
    },
  });
}

function sequence(...responses: Response[]): { mock: ReturnType<typeof vi.fn>; calls: [string, RequestInit][] } {
  const queue = [...responses];
  const calls: [string, RequestInit][] = [];
  const mock = vi.fn(async (url: string, init: RequestInit) => {
    calls.push([url, init]);
    const next = queue.shift();
    if (!next) throw new Error(`fetch inesperado para ${url}`);
    return next;
  });
  vi.stubGlobal('fetch', mock);
  return { mock, calls };
}

function render(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: RENDER_ID,
    status: 'READY',
    format: '9:16',
    filePath: `renders/${RENDER_ID}/base.mp4`,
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
          scenes: [
            { kind: 'title', text: 'Loja aberta', sub: null, items: null, value: null, emoji: null, media: null, mediaFit: null, durationMs: 5000 },
          ],
          hashtags: ['loja'],
        },
      },
    },
    ...overrides,
  };
}

function prismaFake(row: Record<string, unknown> | null = render()) {
  return {
    creativeRender: {
      findUnique: vi.fn(async () => row),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
  };
}

function youtubeFake() {
  return {
    readiness: { ready: false, missing: ['YOUTUBE_REFRESH_TOKEN'] },
    assertReady: vi.fn(),
    upload: vi.fn(),
  };
}

function diskStorage() {
  return {
    driver: 'local' as const,
    exists: vi.fn(async () => true),
    get: vi.fn(),
    publicUrl: vi.fn((key: string) => `/api/uploads/${key}`),
  };
}

function service(
  prisma: ReturnType<typeof prismaFake>,
  publicUrl = 'https://loopgate.sylux.com.br',
  raw: NodeJS.ProcessEnv = metaLive,
): PublishService {
  const meta = new MetaService(new MetaGraphClient(loadMetaConfig(raw)));
  return new PublishService(
    prisma as unknown as PrismaService,
    youtubeFake() as unknown as YouTubeClient,
    meta,
    loadPublishConfig({
      META_VIDEO_POLL_MS: '500',
      META_VIDEO_POLL_MAX_MS: '1000',
      META_VIDEO_POLL_BUDGET_MS: '10000',
    } as NodeJS.ProcessEnv),
    { uploadsDir, publicUrl, apiPrefix: 'api' } as unknown as AppEnv,
    diskStorage() as unknown as StorageService,
  );
}

function fieldsOf(init: RequestInit): Record<string, string> {
  const body = init.body as URLSearchParams | FormData;
  const entries: [string, string][] = [];
  for (const [key, value] of body as unknown as Iterable<[string, FormDataEntryValue]>) {
    entries.push([key, typeof value === 'string' ? value : `[file ${value.name}]`]);
  }
  return Object.fromEntries(entries);
}

async function uploadFailure(...responses: Response[]): Promise<MetaGraphException> {
  sequence(...responses);
  return (await service(prismaFake())
    .publishToMeta(RENDER_ID)
    .catch((caught: unknown) => caught)) as MetaGraphException;
}

beforeEach(async () => {
  uploadsDir = await mkdtemp(join(tmpdir(), 'meta-protocol-'));
  await mkdir(join(uploadsDir, 'renders', RENDER_ID), { recursive: true });
  await writeFile(join(uploadsDir, 'renders', RENDER_ID, 'meta.mp4'), Buffer.alloc(2048, 4));
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(uploadsDir, { recursive: true, force: true });
});

describe('POST /act_<id>/advideos: corpo e resposta do upload', () => {
  it('manda name, title e file_url em form-urlencoded para /act_<id>/advideos com Bearer do system user e recebe {id}', async () => {
    const prisma = prismaFake();
    const { calls } = sequence(json({ id: VIDEO_ID }), statusPayload('ready'));
    const result = await service(prisma).publishToMeta(RENDER_ID);

    const [url, init] = calls[0] as [string, RequestInit];
    expect(url).toMatch(ADVIDEOS_ANY_HOST);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer EAAJ-system-user-token');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/x-www-form-urlencoded');
    expect(fieldsOf(init)).toEqual({
      name: 'Loja aberta hoje',
      title: 'Loja aberta hoje',
      file_url: `https://loopgate.sylux.com.br/api/uploads/renders/${RENDER_ID}/meta.mp4`,
    });
    expect(result).toMatchObject({ platform: 'meta', videoId: VIDEO_ID, reused: false, ready: true });
    expect(prisma.creativeRender.updateMany).toHaveBeenCalledWith({
      where: { id: RENDER_ID, metaVideoId: null },
      data: { metaVideoId: VIDEO_ID },
    });
  });

  it('sobe o arquivo em multipart no host graph-video quando nao ha URL publica alcancavel', async () => {
    const { calls } = sequence(json({ id: VIDEO_ID }), statusPayload('ready'));
    await service(prismaFake(), 'http://localhost:3000').publishToMeta(RENDER_ID);

    const [url, init] = calls[0] as [string, RequestInit];
    expect(url).toBe(ADVIDEOS_VIDEO_URL);
    expect(init.body).toBeInstanceOf(FormData);
    expect(fieldsOf(init)).toEqual({ name: 'Loja aberta hoje', title: 'Loja aberta hoje', source: '[file meta.mp4]' });
  });

  it('manda appsecret_proof junto quando META_APP_SECRET existe', async () => {
    const { calls } = sequence(json({ id: VIDEO_ID }), statusPayload('ready'));
    await service(prismaFake(), 'https://loopgate.sylux.com.br', {
      ...metaLive,
      META_APP_SECRET: 'app-secret',
    } as NodeJS.ProcessEnv).publishToMeta(RENDER_ID);

    expect(fieldsOf((calls[0] as [string, RequestInit])[1]).appsecret_proof).toMatch(/^[0-9a-f]{64}$/);
  });

});

describe('GET /<video-id>?fields=id,status: status assincrono do processamento', () => {
  it('pergunta so id,status e para no primeiro video_status ready', async () => {
    const { calls } = sequence(json({ id: VIDEO_ID }), statusPayload('ready'));
    const result = await service(prismaFake()).publishToMeta(RENDER_ID);

    const [url, init] = calls[1] as [string, RequestInit];
    expect(url).toBe(`https://graph.facebook.com/v27.0/${VIDEO_ID}?fields=id%2Cstatus`);
    expect(init.method).toBe('GET');
    expect(result.ready).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it('continua perguntando enquanto video_status for processing e devolve ready quando vira ready', async () => {
    const { calls } = sequence(
      json({ id: VIDEO_ID }),
      statusPayload('processing'),
      statusPayload('processing'),
      statusPayload('ready'),
    );
    const result = await service(prismaFake()).publishToMeta(RENDER_ID);

    expect(result.ready).toBe(true);
    expect(calls).toHaveLength(4);
  });

  it('video_status ready vale mesmo que publishing_phase ainda nao tenha terminado', async () => {
    sequence(json({ id: VIDEO_ID }), json({ id: VIDEO_ID, status: { video_status: 'ready', publishing_phase: { status: 'not_started' } } }));
    const result = await service(prismaFake()).publishToMeta(RENDER_ID);

    expect(result.ready).toBe(true);
  });

  it('video_status error com a lista de errors vira erro definitivo com as mensagens da Meta', async () => {
    sequence(
      json({ id: VIDEO_ID }),
      statusPayload('error', [{ code: 2_108_006, message: 'Video format not supported' }]),
    );
    const error = (await service(prismaFake())
      .publishToMeta(RENDER_ID)
      .catch((caught: unknown) => caught)) as PublishException;

    expect(error).toBeInstanceOf(PublishException);
    expect(error.retryable).toBe(false);
    expect(error.details.reason).toBe('videoError');
    expect(error.message).toContain('Video format not supported');
  });

  it('video_status expired vira 410, porque o video sumiu da conta antes de ficar pronto', async () => {
    sequence(json({ id: VIDEO_ID }), statusPayload('expired'));
    const error = (await service(prismaFake())
      .publishToMeta(RENDER_ID)
      .catch((caught: unknown) => caught)) as PublishException;

    expect(error.getStatus()).toBe(410);
    expect(error.details.reason).toBe('videoExpired');
  });

  it('estoura o orcamento de poll e devolve ready=false sem perder o metaVideoId ja gravado', async () => {
    const prisma = prismaFake();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => (url.includes('/advideos') ? json({ id: VIDEO_ID }) : statusPayload('processing'))),
    );
    vi.useFakeTimers();
    try {
      const pending = service(prisma).publishToMeta(RENDER_ID);
      for (let step = 0; step < 40; step += 1) await vi.advanceTimersByTimeAsync(500);
      const result = await pending;

      expect(result).toMatchObject({ videoId: VIDEO_ID, ready: false });
      expect(prisma.creativeRender.updateMany).toHaveBeenCalledWith({
        where: { id: RENDER_ID, metaVideoId: null },
        data: { metaVideoId: VIDEO_ID },
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('OAuthException no /act_<id>/advideos', () => {
  it('code 100 (parametro invalido) vira 400 e carrega code e subcode nos detalhes', async () => {
    const invalid = {
      message: '(#100) Invalid parameter',
      code: 100,
      error_subcode: 1_885_183,
      error_user_title: 'Vídeo inválido',
      error_user_msg: 'O arquivo enviado não é um vídeo aceito.',
    };
    const error = await uploadFailure(oauthError(400, invalid), oauthError(400, invalid));

    expect(error).toBeInstanceOf(MetaGraphException);
    expect(error.getStatus()).toBe(400);
    expect(error.details).toMatchObject({ metaCode: 100, metaSubcode: 1_885_183, metaType: 'OAuthException' });
    expect(error.message).toContain('rejeitou os parâmetros');
    expect(error.message).toContain('Vídeo inválido');
    expect(error.message).toContain('fbtrace_id A1bCdEfGhIjK');
  });

  it('code 190 (token expirado) vira 401 falando do META_SYSTEM_USER_TOKEN, sem retentativa', async () => {
    sequence(
      oauthError(401, {
        message: 'Error validating access token: Session has expired',
        code: 190,
        error_subcode: 463,
      }),
    );
    const error = (await service(prismaFake())
      .publishToMeta(RENDER_ID)
      .catch((caught: unknown) => caught)) as MetaGraphException;

    expect(error.getStatus()).toBe(401);
    expect(error.details).toMatchObject({ metaCode: 190, metaSubcode: 463 });
    expect(error.message).toContain('META_SYSTEM_USER_TOKEN');
  });

  it('code 200 (permissao faltando) vira 403 citando ads_management e App Review', async () => {
    const error = await uploadFailure(
      oauthError(403, { message: '(#200) Requires ads_management permission to manage the object', code: 200 }),
    );

    expect(error.getStatus()).toBe(403);
    expect(error.details.metaCode).toBe(200);
    expect(error.message).toContain('ads_management');
  });

  it('code 613 (rate limit) vira 429 depois de esgotar as retentativas do cliente', async () => {
    const limited = { message: '(#613) Calls to this api have exceeded the rate limit', code: 613 };
    const { mock } = sequence(oauthError(400, limited), oauthError(400, limited));
    const error = (await service(prismaFake())
      .publishToMeta(RENDER_ID)
      .catch((caught: unknown) => caught)) as MetaGraphException;

    expect(error.getStatus()).toBe(429);
    expect(error.details.metaCode).toBe(613);
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it('code 368 (bloqueio temporario por comportamento abusivo) vira 403 e nao vira retentativa infinita', async () => {
    const error = await uploadFailure(
      oauthError(403, {
        message: '(#368) The action attempted has been deemed abusive or is otherwise disallowed',
        code: 368,
      }),
    );

    expect(error.getStatus()).toBe(403);
    expect(error.details.metaCode).toBe(368);
  });

  it('erro 500 sem corpo JSON do upload nao vaza HTML para o anunciante', async () => {
    sequence(new Response('<html>500</html>', { status: 500, headers: { 'Content-Type': 'text/html' } }));
    const error = (await service(prismaFake(), 'http://localhost:3000')
      .publishToMeta(RENDER_ID)
      .catch((caught: unknown) => caught)) as MetaGraphException;

    expect(error.getStatus()).toBe(502);
  });

  it('401 no file_url nao tenta o upload direto de novo: credencial ruim nao melhora com multipart', async () => {
    const { mock } = sequence(
      oauthError(401, { message: 'Error validating access token', code: 190 }),
    );
    await service(prismaFake())
      .publishToMeta(RENDER_ID)
      .catch(() => undefined);

    expect(mock).toHaveBeenCalledTimes(1);
  });
});
