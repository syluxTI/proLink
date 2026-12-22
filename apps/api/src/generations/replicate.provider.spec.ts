import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReplicateMediaProvider, describeReplicateError, firstFileUrl, replicateState } from './replicate.provider.js';
import { MediaProviderException, MediaProviderNotConfiguredException } from './media-provider.js';
import {
  DEFAULT_IMAGE_MODEL,
  DEFAULT_VIDEO_MODEL,
  loadMediaProviderConfig,
  mediaProviderReadiness,
  type MediaProviderConfig,
} from './media-provider.config.js';

function config(overrides: Partial<MediaProviderConfig> = {}): MediaProviderConfig {
  return {
    provider: 'replicate',
    apiKey: 'r8-test',
    baseUrl: 'https://api.replicate.com',
    imageModel: DEFAULT_IMAGE_MODEL,
    videoModel: DEFAULT_VIDEO_MODEL,
    requestTimeoutMs: 1000,
    pollIntervalMs: 1,
    imageDeadlineMs: 1000,
    videoDeadlineMs: 1000,
    maxImageBytes: 1024,
    maxVideoBytes: 2048,
    workerEnabled: true,
    workerBatchSize: 1,
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': 'application/json' }),
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

function fileResponse(contentType: string, bytes: number): Response {
  return {
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': contentType }),
    arrayBuffer: async () => new ArrayBuffer(bytes),
  } as unknown as Response;
}

describe('media provider config', () => {
  it('defaults to replicate with the documented base url', () => {
    const loaded = loadMediaProviderConfig({} as NodeJS.ProcessEnv);
    expect(loaded.provider).toBe('replicate');
    expect(loaded.baseUrl).toBe('https://api.replicate.com');
    expect(mediaProviderReadiness(loaded)).toMatchObject({ ready: false, missing: ['MEDIA_PROVIDER_API_KEY'] });
  });

  it('rejects an unknown provider', () => {
    expect(() => loadMediaProviderConfig({ MEDIA_PROVIDER: 'midjourney' } as NodeJS.ProcessEnv)).toThrow(/MEDIA_PROVIDER/);
  });

  it('rejects a base url that is not https', () => {
    expect(() => loadMediaProviderConfig({ MEDIA_PROVIDER_BASE_URL: 'http://api.exemplo.com' } as NodeJS.ProcessEnv)).toThrow(
      /https/,
    );
  });

  it('rejects a model that is not owner/name', () => {
    expect(() => loadMediaProviderConfig({ MEDIA_PROVIDER_IMAGE_MODEL: 'flux' } as NodeJS.ProcessEnv)).toThrow(/owner\/model-name/);
  });

  it('reads the key and marks the provider ready', () => {
    const loaded = loadMediaProviderConfig({ MEDIA_PROVIDER_API_KEY: 'r8-abc' } as NodeJS.ProcessEnv);
    expect(mediaProviderReadiness(loaded).ready).toBe(true);
  });
});

describe('replicate payload helpers', () => {
  it('maps every documented prediction status', () => {
    expect(replicateState('starting')).toBe('PENDING');
    expect(replicateState('processing')).toBe('RUNNING');
    expect(replicateState('succeeded')).toBe('SUCCEEDED');
    expect(replicateState('failed')).toBe('FAILED');
    expect(replicateState('canceled')).toBe('CANCELED');
    expect(replicateState(undefined)).toBe('PENDING');
  });

  it('finds the file url in every documented output shape', () => {
    expect(firstFileUrl('https://cdn/a.png')).toBe('https://cdn/a.png');
    expect(firstFileUrl(['https://cdn/a.png', 'https://cdn/b.png'])).toBe('https://cdn/a.png');
    expect(firstFileUrl({ url: 'https://cdn/a.mp4' })).toBe('https://cdn/a.mp4');
    expect(firstFileUrl({ video: ['https://cdn/a.mp4'] })).toBe('https://cdn/a.mp4');
    expect(firstFileUrl(null)).toBeNull();
    expect(firstFileUrl('not-a-url')).toBeNull();
  });

  it('reads the provider error text', () => {
    expect(describeReplicateError('NSFW content detected')).toBe('NSFW content detected');
    expect(describeReplicateError({ detail: 'Invalid token' })).toBe('Invalid token');
    expect(describeReplicateError(null)).toBeNull();
  });
});

describe('ReplicateMediaProvider', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const request = { jobId: 'job-1', userId: 'user-1', prompt: 'um bolo artesanal' };

  it('fails with a clear error and never simulates a result without a key', async () => {
    const provider = new ReplicateMediaProvider(config({ apiKey: undefined }));
    expect(provider.ready).toBe(false);
    expect(() => provider.assertReady()).toThrow(MediaProviderNotConfiguredException);
    await expect(provider.generateImage(request)).rejects.toBeInstanceOf(MediaProviderNotConfiguredException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('creates an image prediction on the official model endpoint', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: 'pred-1', status: 'starting' }));
    const handle = await new ReplicateMediaProvider(config()).generateImage(request);
    expect(handle).toEqual({ provider: 'replicate', providerJobId: 'pred-1', state: 'PENDING' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`https://api.replicate.com/v1/models/${DEFAULT_IMAGE_MODEL}/predictions`);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer r8-test');
    expect(JSON.parse(init.body as string)).toEqual({ input: { prompt: 'um bolo artesanal' } });
  });

  it('creates a video prediction on the configured video model', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: 'pred-2', status: 'processing' }));
    const handle = await new ReplicateMediaProvider(config()).generateVideo(request);
    expect(handle.state).toBe('RUNNING');
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`https://api.replicate.com/v1/models/${DEFAULT_VIDEO_MODEL}/predictions`);
  });

  it('surfaces the provider error instead of pretending to succeed', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ detail: 'Invalid token' }, 401));
    await expect(new ReplicateMediaProvider(config()).generateImage(request)).rejects.toBeInstanceOf(MediaProviderException);
  });

  it('reads the prediction status and output url', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: 'pred-1', status: 'succeeded', output: ['https://cdn/a.png'] }));
    await expect(new ReplicateMediaProvider(config()).status('pred-1')).resolves.toEqual({
      state: 'SUCCEEDED',
      fileUrl: 'https://cdn/a.png',
      error: null,
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.replicate.com/v1/predictions/pred-1');
  });

  it('treats a success without a file as a failure', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: 'pred-1', status: 'succeeded', output: null }));
    await expect(new ReplicateMediaProvider(config()).status('pred-1')).resolves.toMatchObject({ state: 'FAILED' });
  });

  it('cancels through the documented endpoint', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: 'pred-1', status: 'canceled' }));
    await new ReplicateMediaProvider(config()).cancel('pred-1');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.replicate.com/v1/predictions/pred-1/cancel');
  });

  describe('download', () => {
    it('refuses a payload that is not the expected media type', async () => {
      fetchMock.mockResolvedValueOnce(fileResponse('text/html', 10));
      await expect(new ReplicateMediaProvider(config()).download('https://cdn/a.png', 'IMAGE')).rejects.toBeInstanceOf(
        MediaProviderException,
      );
    });

    it('refuses an empty file', async () => {
      fetchMock.mockResolvedValueOnce(fileResponse('image/png', 0));
      await expect(new ReplicateMediaProvider(config()).download('https://cdn/a.png', 'IMAGE')).rejects.toBeInstanceOf(
        MediaProviderException,
      );
    });

    it('refuses a file above the configured limit', async () => {
      fetchMock.mockResolvedValueOnce(fileResponse('image/png', 2048));
      await expect(new ReplicateMediaProvider(config()).download('https://cdn/a.png', 'IMAGE')).rejects.toBeInstanceOf(
        MediaProviderException,
      );
    });

    it('returns the bytes with the extension for the content type', async () => {
      fetchMock.mockResolvedValueOnce(fileResponse('video/mp4', 512));
      const file = await new ReplicateMediaProvider(config()).download('https://cdn/a.mp4', 'VIDEO');
      expect(file).toMatchObject({ contentType: 'video/mp4', extension: 'mp4', bytes: 512 });
      expect(file.data.byteLength).toBe(512);
    });
  });
});
