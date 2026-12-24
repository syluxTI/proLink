import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CHUNK_UNIT_BYTES, loadPublishConfig } from './publish.config.js';
import { PublishException } from './publish.errors.js';
import { YouTubeClient } from './youtube.client.js';

const TOTAL = CHUNK_UNIT_BYTES * 2;
const SESSION_URL = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=AEnB2Uo-session';
const OPEN_SESSION_URL = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status';

const liveEnv = {
  YOUTUBE_REFRESH_TOKEN: '1//04-refresh-token',
  YOUTUBE_OAUTH_CLIENT_ID: '309960545397-bs5g8ufb.apps.googleusercontent.com',
  YOUTUBE_OAUTH_CLIENT_SECRET: 'GOCSPX-secret',
  YOUTUBE_CHANNEL_ID: 'UCMUUjLpkBFq8V5cohJNuUvw',
  YOUTUBE_CHUNK_BYTES: String(CHUNK_UNIT_BYTES),
  YOUTUBE_MAX_ATTEMPTS: '3',
} as NodeJS.ProcessEnv;

let dir = '';
let file = '';

function client(raw: NodeJS.ProcessEnv = liveEnv): YouTubeClient {
  return new YouTubeClient(loadPublishConfig(raw));
}

function tokenOk(): Response {
  return new Response(
    JSON.stringify({
      access_token: 'ya29.a0AfB_access-token',
      expires_in: 3599,
      scope: 'https://www.googleapis.com/auth/youtube.upload',
      token_type: 'Bearer',
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function sessionOk(): Response {
  return new Response('', { status: 200, headers: { Location: SESSION_URL } });
}

function resumeAt(endByte: number): Response {
  return new Response(null, { status: 308, headers: { Range: `bytes=0-${endByte}` } });
}

function videoOk(status: Record<string, unknown> = { privacyStatus: 'unlisted', uploadStatus: 'uploaded' }): Response {
  return new Response(
    JSON.stringify({
      kind: 'youtube#video',
      etag: 'etag-1',
      id: 'dQw4w9WgXcQ',
      snippet: { channelId: 'UCMUUjLpkBFq8V5cohJNuUvw', title: 'Loja aberta hoje', categoryId: '22' },
      status,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function googleError(httpStatus: number, code: number, message: string, reason: string, domain = 'youtube.video'): Response {
  return new Response(
    JSON.stringify({
      error: { code, message, errors: [{ message, domain, reason }], status: reason },
    }),
    { status: httpStatus, headers: { 'Content-Type': 'application/json' } },
  );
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

async function upload(raw: NodeJS.ProcessEnv = liveEnv): Promise<PublishException> {
  return (await client(raw)
    .upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta hoje', description: 'Entrega no mesmo dia' })
    .catch((caught: unknown) => caught)) as PublishException;
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'youtube-protocol-'));
  file = join(dir, 'youtube.mp4');
  await writeFile(file, Buffer.alloc(TOTAL, 9));
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(dir, { recursive: true, force: true });
});

describe('videos.insert: troca de refresh_token por access_token em oauth2.googleapis.com/token', () => {
  it('manda grant_type=refresh_token com client_id, client_secret e refresh_token no corpo form-urlencoded', async () => {
    const { calls } = sequence(tokenOk(), sessionOk(), resumeAt(CHUNK_UNIT_BYTES - 1), videoOk());
    await client().upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta hoje', description: '' });

    const [url, init] = calls[0] as [string, RequestInit];
    expect(url).toBe('https://oauth2.googleapis.com/token');
    expect(headerOf(init, 'Content-Type')).toBe('application/x-www-form-urlencoded');
    const body = Object.fromEntries(init.body as URLSearchParams);
    expect(body).toEqual({
      client_id: '309960545397-bs5g8ufb.apps.googleusercontent.com',
      client_secret: 'GOCSPX-secret',
      refresh_token: '1//04-refresh-token',
      grant_type: 'refresh_token',
    });
  });

  it('reusa o access_token em memoria no segundo upload em vez de pedir outro, respeitando expires_in', async () => {
    const { calls } = sequence(
      tokenOk(),
      sessionOk(),
      resumeAt(CHUNK_UNIT_BYTES - 1),
      videoOk(),
      sessionOk(),
      resumeAt(CHUNK_UNIT_BYTES - 1),
      videoOk(),
    );
    const reused = client();
    await reused.upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta hoje', description: '' });
    await reused.upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta hoje', description: '' });

    const tokenCalls = calls.filter(([url]) => url === 'https://oauth2.googleapis.com/token');
    expect(tokenCalls).toHaveLength(1);
  });

  it('401 invalid_credentials no refresh vira erro definitivo de credencial, sem abrir sessao de upload', async () => {
    const { mock } = sequence(
      new Response(
        JSON.stringify({ error: 'invalid_client', error_description: 'The OAuth client was not found.' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const error = await upload();

    expect(error).toBeInstanceOf(PublishException);
    expect(error.getStatus()).toBe(401);
    expect(error.retryable).toBe(false);
    expect(error.details.reason).toBe('invalid_client');
    expect(error.message).toContain('YOUTUBE_REFRESH_TOKEN');
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it('200 sem access_token no corpo do token tambem vira 401, porque nao da para autenticar o upload', async () => {
    sequence(new Response(JSON.stringify({ expires_in: 3599, token_type: 'Bearer' }), { status: 200 }));
    const error = await upload();

    expect(error.getStatus()).toBe(401);
    expect(error.message).toContain('access_token');
  });
});

describe('videos.insert: POST /upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', () => {
  it('abre a sessao com X-Upload-Content-Length, X-Upload-Content-Type video/mp4 e corpo snippet/status', async () => {
    const { calls } = sequence(tokenOk(), sessionOk(), resumeAt(CHUNK_UNIT_BYTES - 1), videoOk());
    await client().upload({
      filePath: file,
      bytes: TOTAL,
      title: 'Loja aberta hoje',
      description: 'Entrega no mesmo dia\n\nhttps://loopgate.sylux.com.br/loja',
      tags: ['#loja', 'entrega', ''],
    });

    const [url, init] = calls[1] as [string, RequestInit];
    expect(url).toBe(OPEN_SESSION_URL);
    expect(init.method).toBe('POST');
    expect(headerOf(init, 'Authorization')).toBe('Bearer ya29.a0AfB_access-token');
    expect(headerOf(init, 'Content-Type')).toBe('application/json; charset=UTF-8');
    expect(headerOf(init, 'X-Upload-Content-Length')).toBe(String(TOTAL));
    expect(headerOf(init, 'X-Upload-Content-Type')).toBe('video/mp4');

    const body = JSON.parse(init.body as string) as {
      snippet: { title: string; description: string; categoryId: string; defaultLanguage: string; defaultAudioLanguage: string; tags: string[] };
      status: { privacyStatus: string; selfDeclaredMadeForKids: boolean; embeddable: boolean; license: string };
    };
    expect(body.snippet.title).toBe('Loja aberta hoje');
    expect(body.snippet.description).toContain('https://loopgate.sylux.com.br/loja');
    expect(body.snippet.categoryId).toBe('22');
    expect(body.snippet.defaultLanguage).toBe('pt-BR');
    expect(body.snippet.defaultAudioLanguage).toBe('pt-BR');
    expect(body.snippet.tags).toEqual(['loja', 'entrega']);
    expect(body.status).toEqual({
      privacyStatus: 'unlisted',
      selfDeclaredMadeForKids: false,
      embeddable: true,
      license: 'youtube',
    });
  });

  it('nunca manda privacyStatus public, que virou o padrao da API e exporia o criativo do cliente no canal', async () => {
    const { calls } = sequence(tokenOk(), sessionOk(), resumeAt(CHUNK_UNIT_BYTES - 1), videoOk());
    await client().upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta hoje', description: '' });

    const body = JSON.parse((calls[1] as [string, RequestInit])[1].body as string) as {
      status: { privacyStatus: string };
    };
    expect(body.status.privacyStatus).toBe('unlisted');
    expect(JSON.stringify(body)).not.toContain('"public"');
  });

  it('corta titulo em 100 e descricao em 5000 caracteres, os limites do snippet', async () => {
    const { calls } = sequence(tokenOk(), sessionOk(), resumeAt(CHUNK_UNIT_BYTES - 1), videoOk());
    await client().upload({
      filePath: file,
      bytes: TOTAL,
      title: 'L'.repeat(140),
      description: 'D'.repeat(6000),
      tags: Array.from({ length: 30 }, (_value, index) => `tag${index}`),
    });

    const body = JSON.parse((calls[1] as [string, RequestInit])[1].body as string) as {
      snippet: { title: string; description: string; tags: string[] };
    };
    expect(body.snippet.title).toHaveLength(100);
    expect(body.snippet.description).toHaveLength(5000);
    expect(body.snippet.tags).toHaveLength(15);
  });

  it('200 sem o header Location na abertura da sessao vira erro, porque nao ha para onde mandar os bytes', async () => {
    sequence(tokenOk(), new Response('', { status: 200 }));
    const error = await upload();

    expect(error).toBeInstanceOf(PublishException);
    expect(error.message).toContain('Location');
  });

  it('400 invalidVideoMetadata na abertura da sessao vira 400 definitivo com o motivo no detalhe', async () => {
    const { mock } = sequence(
      tokenOk(),
      googleError(400, 400, 'The request metadata is invalid.', 'invalidVideoMetadata', 'youtube.video'),
    );
    const error = await upload();

    expect(error.getStatus()).toBe(400);
    expect(error.retryable).toBe(false);
    expect(error.details.reason).toBe('invalidVideoMetadata');
    expect(error.details.providerStatus).toBe(400);
    expect(error.message).toContain('rejeitou os metadados');
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it('401 invalid_credentials na abertura da sessao nao vira retentativa', async () => {
    sequence(tokenOk(), googleError(401, 401, 'Invalid Credentials', 'authError', 'global'));
    const error = await upload();

    expect(error.getStatus()).toBe(401);
    expect(error.retryable).toBe(false);
    expect(error.details.reason).toBe('authError');
  });

  it('403 quotaExceeded derruba o upload de vez: a cota diaria de 100 uploads acabou', async () => {
    const { mock } = sequence(
      tokenOk(),
      googleError(403, 403, 'The request cannot be completed because you have exceeded your quota.', 'quotaExceeded', 'usageLimits'),
    );
    const error = await upload();

    expect(error.getStatus()).toBe(429);
    expect(error.retryable).toBe(false);
    expect(error.details.reason).toBe('quotaExceeded');
    expect(error.message).toContain('100 uploads por dia');
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it('403 uploadLimitExceeded tambem e definitivo, mesmo sendo por canal e nao por projeto', async () => {
    sequence(
      tokenOk(),
      googleError(403, 403, 'The user has exceeded the number of videos they may upload.', 'uploadLimitExceeded', 'youtube.video'),
    );
    const error = await upload();

    expect(error.getStatus()).toBe(429);
    expect(error.retryable).toBe(false);
    expect(error.details.reason).toBe('uploadLimitExceeded');
  });

  it('403 rateLimitExceeded e retentavel e vira 429, diferente da cota diaria', async () => {
    const { mock } = sequence(
      tokenOk(),
      googleError(403, 403, 'Too many requests.', 'rateLimitExceeded', 'usageLimits'),
      sessionOk(),
      resumeAt(CHUNK_UNIT_BYTES - 1),
      videoOk(),
    );
    const error = await upload();

    expect(error.getStatus()).toBe(429);
    expect(error.retryable).toBe(true);
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it('403 youtubeSignupRequired aponta canal inexistente e nao adianta repetir', async () => {
    sequence(
      tokenOk(),
      googleError(403, 403, 'The user does not have a YouTube channel.', 'youtubeSignupRequired', 'youtube.video'),
    );
    const error = await upload();

    expect(error.getStatus()).toBe(403);
    expect(error.retryable).toBe(false);
    expect(error.message).toContain('escopo youtube.upload');
  });
});

describe('videos.insert: PUT dos bytes na sessao retomavel', () => {
  it('manda Content-Range bytes inicio-fim/total em cada chunk e nunca segue redirect sozinho', async () => {
    const { calls } = sequence(tokenOk(), sessionOk(), resumeAt(CHUNK_UNIT_BYTES - 1), videoOk());
    await client().upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta hoje', description: '' });

    const puts = calls.slice(2);
    expect(puts.map(([, init]) => headerOf(init, 'Content-Range'))).toEqual([
      `bytes 0-${CHUNK_UNIT_BYTES - 1}/${TOTAL}`,
      `bytes ${CHUNK_UNIT_BYTES}-${TOTAL - 1}/${TOTAL}`,
    ]);
    expect(puts.every(([url]) => url === SESSION_URL)).toBe(true);
    expect(puts.every(([, init]) => init.method === 'PUT')).toBe(true);
    expect(puts.every(([, init]) => init.redirect === 'manual')).toBe(true);
    expect(puts.every(([, init]) => headerOf(init, 'Content-Type') === 'video/mp4')).toBe(true);
  });

  it('308 Resume Incomplete com Range bytes=0-N continua exatamente do byte N+1', async () => {
    const { calls } = sequence(tokenOk(), sessionOk(), resumeAt(CHUNK_UNIT_BYTES - 1), videoOk());
    await client().upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta hoje', description: '' });

    expect(headerOf((calls[3] as [string, RequestInit])[1], 'Content-Range')).toBe(
      `bytes ${CHUNK_UNIT_BYTES}-${TOTAL - 1}/${TOTAL}`,
    );
  });

  it('308 sem header Range nenhum recomeca do byte 0, que e o que o Google manda quando nada chegou', async () => {
    const { calls } = sequence(
      tokenOk(),
      sessionOk(),
      new Response(null, { status: 308 }),
      resumeAt(CHUNK_UNIT_BYTES - 1),
      videoOk(),
    );
    await client().upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta hoje', description: '' });

    expect(headerOf((calls[3] as [string, RequestInit])[1], 'Content-Range')).toBe(`bytes 0-${CHUNK_UNIT_BYTES - 1}/${TOTAL}`);
  });

  it('interrupcao no meio do resumable: 500 internalError consulta bytes */total e retoma pelo Range devolvido', async () => {
    const { calls } = sequence(
      tokenOk(),
      sessionOk(),
      googleError(500, 500, 'Internal error encountered.', 'internalError', 'global'),
      resumeAt(CHUNK_UNIT_BYTES - 1),
      videoOk(),
    );
    const result = await client().upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta hoje', description: '' });

    expect(result.videoId).toBe('dQw4w9WgXcQ');
    expect(headerOf((calls[3] as [string, RequestInit])[1], 'Content-Range')).toBe(`bytes */${TOTAL}`);
    expect(headerOf((calls[3] as [string, RequestInit])[1], 'Content-Length')).toBe('0');
    expect(headerOf((calls[4] as [string, RequestInit])[1], 'Content-Range')).toBe(
      `bytes ${CHUNK_UNIT_BYTES}-${TOTAL - 1}/${TOTAL}`,
    );
  });

  it('consulta de status que ja devolve o video pronto encerra o upload sem reenviar bytes', async () => {
    const { mock } = sequence(
      tokenOk(),
      sessionOk(),
      googleError(503, 503, 'Backend Error', 'backendError', 'global'),
      videoOk(),
    );
    const result = await client().upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta hoje', description: '' });

    expect(result.videoId).toBe('dQw4w9WgXcQ');
    expect(result.privacyStatus).toBe('unlisted');
    expect(mock).toHaveBeenCalledTimes(4);
  });

  it('desiste depois de YOUTUBE_MAX_ATTEMPTS quedas seguidas de 503 e devolve erro retentavel', async () => {
    const { mock } = sequence(
      tokenOk(),
      sessionOk(),
      googleError(503, 503, 'Backend Error', 'backendError', 'global'),
      new Response(null, { status: 308 }),
      googleError(503, 503, 'Backend Error', 'backendError', 'global'),
      new Response(null, { status: 308 }),
      googleError(503, 503, 'Backend Error', 'backendError', 'global'),
    );
    const error = await upload();

    expect(error).toBeInstanceOf(PublishException);
    expect(error.retryable).toBe(true);
    expect(error.details.reason).toBe('backendError');
    expect(mock).toHaveBeenCalledTimes(7);
  });

  it('404 na sessao e tratado como retentavel, porque a sessao retomavel expirou e precisa de outra', async () => {
    const { mock } = sequence(
      tokenOk(),
      sessionOk(),
      googleError(404, 404, 'Not Found', 'notFound', 'global'),
      googleError(404, 404, 'Not Found', 'notFound', 'global'),
    );
    const error = await upload();

    expect(error.getStatus()).toBe(502);
    expect(error.retryable).toBe(true);
    expect(error.message).toContain('sessão de upload retomável expirou');
    expect(mock).toHaveBeenCalledTimes(4);
  });

  it('uploadStatus rejected com rejectionReason duplicate derruba o render sem gravar id de video', async () => {
    sequence(
      tokenOk(),
      sessionOk(),
      resumeAt(CHUNK_UNIT_BYTES - 1),
      videoOk({ privacyStatus: 'unlisted', uploadStatus: 'rejected', rejectionReason: 'duplicate' }),
    );
    const error = await upload();

    expect(error).toBeInstanceOf(PublishException);
    expect(error.getStatus()).toBe(422);
    expect(error.retryable).toBe(false);
    expect(error.details.reason).toBe('rejected:duplicate');
    expect(error.message).toContain('uploadStatus rejected');
  });

  it('uploadStatus rejected com rejectionReason copyright aparece no erro para o anunciante entender', async () => {
    sequence(
      tokenOk(),
      sessionOk(),
      resumeAt(CHUNK_UNIT_BYTES - 1),
      videoOk({ privacyStatus: 'unlisted', uploadStatus: 'rejected', rejectionReason: 'copyright' }),
    );
    const error = await upload();

    expect(error.details.reason).toBe('rejected:copyright');
    expect(error.retryable).toBe(false);
  });

  it('uploadStatus failed com failureReason conversion vira erro definitivo de arquivo, nao de rede', async () => {
    sequence(
      tokenOk(),
      sessionOk(),
      resumeAt(CHUNK_UNIT_BYTES - 1),
      videoOk({ privacyStatus: 'unlisted', uploadStatus: 'failed', failureReason: 'conversion' }),
    );
    const error = await upload();

    expect(error.getStatus()).toBe(422);
    expect(error.retryable).toBe(false);
    expect(error.details.reason).toBe('failed:conversion');
    expect(error.message).toContain('uploadStatus failed');
  });

  it('uploadStatus uploaded com processingStatus processing e sucesso: o id ja serve para o anuncio', async () => {
    sequence(
      tokenOk(),
      sessionOk(),
      resumeAt(CHUNK_UNIT_BYTES - 1),
      new Response(
        JSON.stringify({
          id: 'dQw4w9WgXcQ',
          status: { privacyStatus: 'unlisted', uploadStatus: 'uploaded', embeddable: true },
          processingDetails: { processingStatus: 'processing', processingProgress: { partsTotal: 3, partsProcessed: 1 } },
        }),
        { status: 200 },
      ),
    );
    const result = await client().upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta hoje', description: '' });

    expect(result).toEqual({ videoId: 'dQw4w9WgXcQ', privacyStatus: 'unlisted', chunks: 2 });
  });

  it('200 sem id no fim do upload vira erro, porque nao da para gravar youtubeVideoId', async () => {
    sequence(
      tokenOk(),
      sessionOk(),
      resumeAt(CHUNK_UNIT_BYTES - 1),
      new Response(JSON.stringify({ status: { privacyStatus: 'unlisted' } }), { status: 200 }),
    );
    const error = await upload();

    expect(error.message).toContain('id de video');
  });

  it('resposta HTML em vez de JSON (proxy no caminho) nao quebra o parser e vira erro de gateway', async () => {
    sequence(
      tokenOk(),
      sessionOk(),
      new Response('<html><title>502 Bad Gateway</title></html>', { status: 502, headers: { 'Content-Type': 'text/html' } }),
      resumeAt(CHUNK_UNIT_BYTES - 1),
      videoOk(),
    );
    const result = await client().upload({ filePath: file, bytes: TOTAL, title: 'Loja aberta hoje', description: '' });

    expect(result.videoId).toBe('dQw4w9WgXcQ');
  });

  it('timeout do PUT vira erro de transporte retentavel, sem deixar o AbortController vazar', async () => {
    const mock = vi.fn(async (url: string) => {
      if (url === 'https://oauth2.googleapis.com/token') return tokenOk();
      const abort = new Error('The operation was aborted');
      abort.name = 'AbortError';
      throw abort;
    });
    vi.stubGlobal('fetch', mock);
    const error = await upload();

    expect(error.getStatus()).toBe(502);
    expect(error.retryable).toBe(true);
    expect(error.details.reason).toBe('transport');
    expect(error.message).toContain('tempo limite');
  });

  it('arquivo que encolhe no meio do upload para na hora, em vez de mandar bytes errados', async () => {
    const { calls } = sequence(tokenOk(), sessionOk(), resumeAt(CHUNK_UNIT_BYTES - 1), resumeAt(TOTAL - 1));
    const error = (await client()
      .upload({ filePath: file, bytes: TOTAL + CHUNK_UNIT_BYTES, title: 'Loja aberta hoje', description: '' })
      .catch((caught: unknown) => caught)) as PublishException;

    expect(error).toBeInstanceOf(PublishException);
    expect(error.details.reason).toBe('shortRead');
    expect(error.retryable).toBe(false);
    expect(calls.length).toBeLessThanOrEqual(4);
  });
});
