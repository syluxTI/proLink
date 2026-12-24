import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HttpStatus, type HttpException } from '@nestjs/common';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import type { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { AppEnv } from '../config/env.js';
import { LocalStorageService } from './local-storage.service.js';
import { S3StorageService } from './s3-storage.service.js';
import { buildMediaKey } from './storage.keys.js';

const USER = '22222222-2222-4222-8222-222222222222';

function awsError(name: string, httpStatusCode?: number): Error {
  const error = new Error(name);
  error.name = name;
  if (httpStatusCode !== undefined) {
    Object.assign(error, { $metadata: { httpStatusCode } });
  }
  return error;
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  try {
    await promise;
    return HttpStatus.OK;
  } catch (error) {
    return (error as HttpException).getStatus();
  }
}

function envWith(overrides: Partial<AppEnv['storage']> & { uploadsDir?: string }): AppEnv {
  const { uploadsDir, ...storage } = overrides;
  return {
    apiPrefix: 'api',
    publicUrl: 'https://loopgate.sylux.com.br',
    uploadsDir: uploadsDir ?? './uploads',
    storage: {
      driver: 'local',
      signedUrlTtl: 300,
      s3: {
        endpoint: undefined,
        region: 'us-east-1',
        bucket: 'loopgate',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
        forcePathStyle: true,
        publicBaseUrl: undefined,
      },
      ...storage,
    },
  } as unknown as AppEnv;
}

describe('LocalStorageService', () => {
  let root: string;
  let service: LocalStorageService;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'lg-storage-'));
    service = new LocalStorageService(envWith({ uploadsDir: root }));
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('writes, reads, checks and deletes an object under the user prefix', async () => {
    const key = buildMediaKey(USER, 'IMAGE', 'webp');
    await service.put(key, Buffer.from('hello'), { contentType: 'image/webp' });

    await expect(service.exists(key)).resolves.toBe(true);
    await expect(readFile(join(root, key), 'utf8')).resolves.toBe('hello');

    const object = await service.get(key);
    const chunks: Buffer[] = [];
    for await (const chunk of object.body) chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).toString('utf8')).toBe('hello');
    expect(object.bytes).toBe(5);

    await service.delete(key);
    await expect(service.exists(key)).resolves.toBe(false);
  });

  it('serves the object through the static uploads prefix', () => {
    expect(service.publicUrl(`users/${USER}/image/a.webp`)).toBe(`/api/uploads/users/${USER}/image/a.webp`);
  });

  it('has no real signing and falls back to the public url', async () => {
    await expect(service.signedUrl(`users/${USER}/image/a.webp`, 60)).resolves.toBe(
      `/api/uploads/users/${USER}/image/a.webp`,
    );
  });

  it('refuses keys that escape the uploads root', async () => {
    await expect(service.get('../outside.webp')).rejects.toThrow(/Chave de arquivo inválida/);
    await expect(service.put('../outside.webp', Buffer.from('x'), { contentType: 'image/webp' })).rejects.toThrow(
      /Chave de arquivo inválida/,
    );
  });

  it('raises a 404 for a missing object', async () => {
    await expect(service.get(`users/${USER}/image/missing.webp`)).rejects.toThrow(/não encontrado/);
  });

  it('supports legacy flat keys written before the user prefix', async () => {
    const legacy = 'cover-33333333-3333-4333-8333-333333333333.webp';
    await writeFile(join(root, legacy), 'legacy');
    await expect(service.exists(legacy)).resolves.toBe(true);
    await service.delete(legacy);
    await expect(service.exists(legacy)).resolves.toBe(false);
  });
});

describe('S3StorageService', () => {
  function build(overrides: Partial<AppEnv['storage']['s3']> = {}) {
    const send = vi.fn(async () => ({}) as never);
    const signer = vi.fn(
      async (_client: S3Client, _command: GetObjectCommand, _options: { expiresIn: number }) =>
        'https://signed.example/object?sig=1',
    );
    const env = envWith({ driver: 's3', s3: { ...envWith({}).storage.s3, ...overrides } });
    const service = new S3StorageService(env, { send } as unknown as S3Client, signer as never);
    return { service, send, signer };
  }

  it('puts the object into the configured bucket with the content type and checksum', async () => {
    const { service, send } = build();
    const key = buildMediaKey(USER, 'IMAGE', 'webp');
    await service.put(key, Buffer.from('abc'), { contentType: 'image/webp', checksum: 'deadbeef' });

    expect(send).toHaveBeenCalledTimes(1);
    const input = (send.mock.calls[0] as unknown as [{ input: Record<string, unknown> }])[0].input;
    expect(input).toMatchObject({
      Bucket: 'loopgate',
      Key: key,
      ContentType: 'image/webp',
      ContentLength: 3,
      Metadata: { sha256: 'deadbeef' },
    });
  });

  it('signs a download url with a clamped ttl', async () => {
    const { service, signer } = build();
    await expect(service.signedUrl(`users/${USER}/image/a.webp`, 120)).resolves.toBe(
      'https://signed.example/object?sig=1',
    );
    expect(signer.mock.calls[0]?.[2]).toEqual({ expiresIn: 120 });

    await service.signedUrl(`users/${USER}/image/a.webp`, 99999);
    expect(signer.mock.calls[1]?.[2]).toEqual({ expiresIn: 3600 });

    await service.signedUrl(`users/${USER}/image/a.webp`, 1);
    expect(signer.mock.calls[2]?.[2]).toEqual({ expiresIn: 30 });
  });

  it('reports exists from HeadObject and swallows the error as false', async () => {
    const { service, send } = build();
    await expect(service.exists(`users/${USER}/image/a.webp`)).resolves.toBe(true);
    send.mockRejectedValueOnce(new Error('NotFound') as never);
    await expect(service.exists(`users/${USER}/image/a.webp`)).resolves.toBe(false);
  });

  it('turns a missing object into a 404', async () => {
    const { service, send } = build();
    send.mockRejectedValueOnce(new Error('NoSuchKey') as never);
    await expect(service.get(`users/${USER}/image/a.webp`)).rejects.toThrow(/não encontrado/);
  });

  it('builds path-style, virtual-host and cdn object urls', () => {
    expect(build({ endpoint: 'https://minio.local:9000', forcePathStyle: true }).service.objectUrl('a/b.webp')).toBe(
      'https://minio.local:9000/loopgate/a/b.webp',
    );
    expect(build({ endpoint: 'https://s3.example.com', forcePathStyle: false }).service.objectUrl('a/b.webp')).toBe(
      'https://loopgate.s3.example.com/a/b.webp',
    );
    expect(build({ publicBaseUrl: 'https://cdn.example.com' }).service.objectUrl('a/b.webp')).toBe(
      'https://cdn.example.com/a/b.webp',
    );
    expect(build({ endpoint: undefined, region: 'sa-east-1' }).service.objectUrl('a/b.webp')).toBe(
      'https://loopgate.s3.sa-east-1.amazonaws.com/a/b.webp',
    );
  });

  it('keeps the persisted url on the api route so it never expires', () => {
    expect(build({ endpoint: 'https://t3.storageapi.dev', forcePathStyle: false }).service.publicUrl('a/b.webp')).toBe(
      'https://loopgate.sylux.com.br/api/uploads/a/b.webp',
    );
    expect(build({ publicBaseUrl: 'https://cdn.example.com' }).service.publicUrl('a/b.webp')).toBe(
      'https://cdn.example.com/a/b.webp',
    );
  });

  it('refuses unsafe keys before touching the client', async () => {
    const { service, send } = build();
    await expect(service.put('../x.webp', Buffer.from('x'), { contentType: 'image/webp' })).rejects.toThrow(
      /Chave de arquivo inválida/,
    );
    expect(send).not.toHaveBeenCalled();
  });

  it('sends the content length declared for a stream body', async () => {
    const { service, send } = build();
    const stream = Readable.from([Buffer.from('mp4')]);
    await service.put('renders/abc/meta.mp4', stream, { contentType: 'video/mp4', contentLength: 2048 });
    const input = (send.mock.calls[0] as unknown as [{ input: Record<string, unknown> }])[0].input;
    expect(input).toMatchObject({ Key: 'renders/abc/meta.mp4', ContentType: 'video/mp4', ContentLength: 2048 });
  });

  describe('failures', () => {
    it('retries a dropped connection and succeeds on the next attempt', async () => {
      const { service, send } = build();
      send.mockRejectedValueOnce(awsError('ECONNRESET') as never);
      await service.put('renders/abc/meta.mp4', Buffer.from('x'), { contentType: 'video/mp4' });
      expect(send).toHaveBeenCalledTimes(2);
    });

    it('retries a 503 SlowDown and gives up as 503 after three attempts', async () => {
      const { service, send } = build();
      send.mockRejectedValue(awsError('SlowDown', 503) as never);
      await expect(statusOf(service.put('a/b.webp', Buffer.from('x'), { contentType: 'image/webp' }))).resolves.toBe(
        HttpStatus.SERVICE_UNAVAILABLE,
      );
      expect(send).toHaveBeenCalledTimes(3);
    });

    it('surfaces a network failure as 503 after exhausting the retries', async () => {
      const { service, send } = build();
      send.mockRejectedValue(awsError('ETIMEDOUT') as never);
      await expect(statusOf(service.get('a/b.webp'))).resolves.toBe(HttpStatus.SERVICE_UNAVAILABLE);
      expect(send).toHaveBeenCalledTimes(3);
    });

    it('turns a 403 into a forbidden error without retrying', async () => {
      const { service, send } = build();
      send.mockRejectedValue(awsError('AccessDenied', 403) as never);
      await expect(statusOf(service.get('a/b.webp'))).resolves.toBe(HttpStatus.FORBIDDEN);
      expect(send).toHaveBeenCalledTimes(1);
    });

    it('turns a 404 into a not found error without retrying', async () => {
      const { service, send } = build();
      send.mockRejectedValue(awsError('NotFound', 404) as never);
      await expect(statusOf(service.get('a/b.webp'))).resolves.toBe(HttpStatus.NOT_FOUND);
      expect(send).toHaveBeenCalledTimes(1);
    });

    it('treats a NoSuchKey without http metadata as a missing object', async () => {
      const { service, send } = build();
      send.mockRejectedValue(awsError('NoSuchKey') as never);
      await expect(statusOf(service.delete('a/b.webp'))).resolves.toBe(HttpStatus.NOT_FOUND);
      expect(send).toHaveBeenCalledTimes(1);
    });

    it('reports an empty body as a missing object', async () => {
      const { service, send } = build();
      send.mockResolvedValueOnce({ $metadata: {} } as never);
      await expect(statusOf(service.get('a/b.webp'))).resolves.toBe(HttpStatus.NOT_FOUND);
    });

    it('turns a full bucket into 507 insufficient storage', async () => {
      const { service, send } = build();
      send.mockRejectedValue(awsError('QuotaExceeded', 400) as never);
      await expect(statusOf(service.put('a/b.webp', Buffer.from('x'), { contentType: 'image/webp' }))).resolves.toBe(
        HttpStatus.INSUFFICIENT_STORAGE,
      );
      expect(send).toHaveBeenCalledTimes(1);
    });

    it('reports exists as false when the head request keeps failing', async () => {
      const { service, send } = build();
      send.mockRejectedValue(awsError('ECONNRESET') as never);
      await expect(service.exists('a/b.webp')).resolves.toBe(false);
      expect(send).toHaveBeenCalledTimes(3);
    });
  });
});
