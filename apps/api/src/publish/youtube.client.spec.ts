import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CHUNK_UNIT_BYTES, loadPublishConfig, normalizeChunkBytes } from './publish.config.js';
import { PublishException, YouTubeNotConfiguredException } from './publish.errors.js';
import { YouTubeClient } from './youtube.client.js';

const TOTAL = CHUNK_UNIT_BYTES * 2 + 1024;

const liveEnv = {
  YOUTUBE_REFRESH_TOKEN: '1//0-refresh-token',
  YOUTUBE_CHANNEL_ID: 'UCMUUjLpkBFq8V5cohJNuUvw',
  YOUTUBE_OAUTH_CLIENT_ID: '123-abc.apps.googleusercontent.com',
  YOUTUBE_OAUTH_CLIENT_SECRET: 'GOCSPX-secret',
  YOUTUBE_CHUNK_BYTES: String(CHUNK_UNIT_BYTES),
  YOUTUBE_MAX_ATTEMPTS: '3',
} as NodeJS.ProcessEnv;

const SESSION_URL = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=session-1';

let dir = '';
let file = '';

function client(raw: NodeJS.ProcessEnv = liveEnv): YouTubeClient {
  return new YouTubeClient(loadPublishConfig(raw));
}

function tokenOk(): Response {
  return new Response(JSON.stringify({ access_token: 'ya29.access-token', expires_in: 3599 }), { status: 200 });
}

function sessionOk(): Response {
  return new Response('', { status: 200, headers: { Location: SESSION_URL } });
}

function resumeAt(endByte: number): Response {
  return new Response(null, { status: 308, headers: { Range: `bytes=0-${endByte}` } });
}

function videoOk(id = 'yt-video-1'): Response {
  return new Response(JSON.stringify({ id, status: { privacyStatus: 'unlisted' } }), { status: 200 });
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

function headerOf(init: RequestInit, name: string): string | undefined {
  return (init.headers as Record<string, string> | undefined)?.[name];
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'publish-spec-'));
  file = join(dir, 'youtube.mp4');
  await writeFile(file, Buffer.alloc(TOTAL, 7));
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(dir, { recursive: true, force: true });
});

describe('publish config', () => {
  it('arredonda o chunk para multiplo de 256 KB', () => {
    expect(normalizeChunkBytes(CHUNK_UNIT_BYTES * 3 + 100)).toBe(CHUNK_UNIT_BYTES * 3);
    expect(normalizeChunkBytes(1)).toBe(CHUNK_UNIT_BYTES);
    expect(loadPublishConfig(liveEnv).youtube.chunkBytes % CHUNK_UNIT_BYTES).toBe(0);
  });

  it('reaproveita o client OAuth do Google Ads quando nao ha um proprio do YouTube', () => {
    const config = loadPublishConfig({
      YOUTUBE_REFRESH_TOKEN: '1//0-refresh-token',
      GOOGLE_ADS_OAUTH_CLIENT_ID: 'ads.apps.googleusercontent.com',
      GOOGLE_ADS_OAUTH_CLIENT_SECRET: 'GOCSPX-ads',
    } as NodeJS.ProcessEnv);
    expect(config.youtube.clientId).toBe('ads.apps.googleusercontent.com');
    expect(config.youtube.clientSecret).toBe('GOCSPX-ads');
  });

  it('lista o que falta quando nao ha credencial nenhuma', () => {
    const readiness = client({} as NodeJS.ProcessEnv).readiness;
    expect(readiness.ready).toBe(false);
    expect(readiness.missing).toContain('YOUTUBE_REFRESH_TOKEN');
  });
});

describe('YouTubeClient sem credenciais', () => {
  it('falha antes de qualquer chamada de rede', async () => {
    const { mock } = sequence();
    await expect(
      client({} as NodeJS.ProcessEnv).upload({ filePath: file, bytes: TOTAL, title: 'x', description: 'y' }),
    ).rejects.toBeInstanceOf(YouTubeNotConfiguredException);
    expect(mock).not.toHaveBeenCalled();
  });
});

describe('YouTubeClient upload retomavel', () => {
  it('abre a sessao mandando privacyStatus unlisted explicitamente', async () => {
    const { calls } = sequence(tokenOk(), sessionOk(), resumeAt(CHUNK_UNIT_BYTES - 1), resumeAt(CHUNK_UNIT_BYTES * 2 - 1), videoOk());
    const result = await client().upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta', description: 'Entrega hoje', tags: ['#loja'] });

    expect(result.videoId).toBe('yt-video-1');
    const [url, init] = calls[1] as [string, RequestInit];
    expect(url).toBe('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status');
    expect(headerOf(init, 'X-Upload-Content-Length')).toBe(String(TOTAL));
    expect(headerOf(init, 'X-Upload-Content-Type')).toBe('video/mp4');
    expect(headerOf(init, 'Authorization')).toBe('Bearer ya29.access-token');

    const body = JSON.parse(init.body as string) as Record<string, Record<string, unknown>>;
    expect(body['status']?.['privacyStatus']).toBe('unlisted');
    expect(body['status']?.['selfDeclaredMadeForKids']).toBe(false);
    expect(body['snippet']?.['defaultLanguage']).toBe('pt-BR');
    expect(body['snippet']?.['title']).toBe('Loja aberta');
    expect(body['snippet']?.['tags']).toEqual(['loja']);
  });

  it('percorre os chunks em multiplos de 256 KB seguindo o 308 do meio', async () => {
    const { calls } = sequence(tokenOk(), sessionOk(), resumeAt(CHUNK_UNIT_BYTES - 1), resumeAt(CHUNK_UNIT_BYTES * 2 - 1), videoOk());
    const result = await client().upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta', description: '' });

    expect(result.chunks).toBe(3);
    const ranges = calls.slice(2).map(([, init]) => headerOf(init, 'Content-Range'));
    expect(ranges).toEqual([
      `bytes 0-${CHUNK_UNIT_BYTES - 1}/${TOTAL}`,
      `bytes ${CHUNK_UNIT_BYTES}-${CHUNK_UNIT_BYTES * 2 - 1}/${TOTAL}`,
      `bytes ${CHUNK_UNIT_BYTES * 2}-${TOTAL - 1}/${TOTAL}`,
    ]);
    for (const [, init] of calls.slice(2, 4)) {
      expect(Number(headerOf(init, 'Content-Length')) % CHUNK_UNIT_BYTES).toBe(0);
    }
    expect(calls.slice(2).every(([url]) => url === SESSION_URL)).toBe(true);
  });

  it('nao segue o 308 como redirect', async () => {
    const { calls } = sequence(tokenOk(), sessionOk(), resumeAt(CHUNK_UNIT_BYTES - 1), resumeAt(CHUNK_UNIT_BYTES * 2 - 1), videoOk());
    await client().upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta', description: '' });
    expect(calls.every(([, init]) => init.redirect === 'manual')).toBe(true);
  });

  it('retoma do byte que o Range informa depois de um 503', async () => {
    const { calls } = sequence(
      tokenOk(),
      sessionOk(),
      new Response(JSON.stringify({ error: { code: 503, message: 'Backend Error', errors: [{ reason: 'backendError' }] } }), { status: 503 }),
      resumeAt(CHUNK_UNIT_BYTES - 1),
      resumeAt(CHUNK_UNIT_BYTES * 2 - 1),
      videoOk(),
    );
    const result = await client().upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta', description: '' });

    expect(result.videoId).toBe('yt-video-1');
    expect(headerOf((calls[3] as [string, RequestInit])[1], 'Content-Range')).toBe(`bytes */${TOTAL}`);
    expect(headerOf((calls[4] as [string, RequestInit])[1], 'Content-Range')).toBe(
      `bytes ${CHUNK_UNIT_BYTES}-${CHUNK_UNIT_BYTES * 2 - 1}/${TOTAL}`,
    );
  });

  it('trata cota diaria estourada como erro definitivo', async () => {
    const { mock } = sequence(
      tokenOk(),
      sessionOk(),
      new Response(
        JSON.stringify({ error: { code: 403, message: 'The user has exceeded the number of videos they may upload.', errors: [{ reason: 'uploadLimitExceeded' }] } }),
        { status: 403 },
      ),
    );
    const error = (await client()
      .upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta', description: '' })
      .catch((caught: unknown) => caught)) as PublishException;

    expect(error).toBeInstanceOf(PublishException);
    expect(error.retryable).toBe(false);
    expect(error.getStatus()).toBe(429);
    expect(error.message).toContain('cota');
    expect(mock).toHaveBeenCalledTimes(3);
  });

  it('trata refresh token recusado como erro definitivo de credencial', async () => {
    sequence(new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }), { status: 400 }));
    const error = (await client()
      .upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta', description: '' })
      .catch((caught: unknown) => caught)) as PublishException;

    expect(error.getStatus()).toBe(401);
    expect(error.retryable).toBe(false);
    expect(error.message).toContain('YOUTUBE_REFRESH_TOKEN');
  });

  it('marca queda de rede como retentavel', async () => {
    const mock = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    vi.stubGlobal('fetch', mock);
    const error = (await client()
      .upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta', description: '' })
      .catch((caught: unknown) => caught)) as PublishException;

    expect(error.retryable).toBe(true);
    expect(error.getStatus()).toBe(502);
  });

  it('recusa arquivo vazio sem abrir sessao', async () => {
    const { mock } = sequence();
    const error = (await client()
      .upload({ filePath: file, bytes: 0, title: 'Loja aberta', description: '' })
      .catch((caught: unknown) => caught)) as PublishException;
    expect(error.retryable).toBe(false);
    expect(mock).not.toHaveBeenCalled();
  });
});
