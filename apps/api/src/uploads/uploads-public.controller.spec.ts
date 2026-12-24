import { HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppEnv } from '../config/env.js';
import type { StorageService } from '../storage/storage.types.js';
import { PublicUploadsController } from './uploads-public.controller.js';

const KEY = ['users', '44444444-4444-4444-8444-444444444444', 'image', '55555555-5555-4555-8555-555555555555.webp'];

function responseStub() {
  const headers = new Map<string, string>();
  return {
    headers,
    setHeader: vi.fn((name: string, value: string) => headers.set(name, value)),
    redirect: vi.fn(),
  };
}

describe('PublicUploadsController', () => {
  let storage: {
    driver: 'local' | 's3';
    exists: ReturnType<typeof vi.fn>;
    signedUrl: ReturnType<typeof vi.fn>;
    publicUrl: ReturnType<typeof vi.fn>;
  };
  let res: ReturnType<typeof responseStub>;
  let signedUrlTtl: number;

  function controller(): PublicUploadsController {
    const env = { apiPrefix: 'api', publicUrl: 'https://loopgate.sylux.com.br', storage: { signedUrlTtl } };
    return new PublicUploadsController(env as unknown as AppEnv, storage as unknown as StorageService);
  }

  beforeEach(() => {
    signedUrlTtl = 300;
    storage = {
      driver: 's3',
      exists: vi.fn(async () => true),
      signedUrl: vi.fn(
        async (key: string) => `https://files-abc.t3.storageapi.dev/${key}?X-Amz-Expires=300&X-Amz-Signature=deadbeef`,
      ),
      publicUrl: vi.fn((key: string) => `https://loopgate.sylux.com.br/api/uploads/${key}`),
    };
    res = responseStub();
  });

  it('redirects a legacy uploads url to a freshly signed bucket url', async () => {
    await controller().serve(KEY, res as unknown as Response);

    expect(storage.exists).toHaveBeenCalledWith(KEY.join('/'));
    expect(storage.signedUrl).toHaveBeenCalledWith(KEY.join('/'), 300);
    expect(storage.publicUrl).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(
      HttpStatus.FOUND,
      `https://files-abc.t3.storageapi.dev/${KEY.join('/')}?X-Amz-Expires=300&X-Amz-Signature=deadbeef`,
    );
  });

  it('caches the redirect for a fraction of the signature lifetime', async () => {
    await controller().serve(KEY, res as unknown as Response);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=60');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Content-Security-Policy')).toBe("default-src 'none'; sandbox");
    expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('same-site');
  });

  it('never caches the redirect longer than the signature itself', async () => {
    signedUrlTtl = 30;
    await controller().serve(KEY, res as unknown as Response);
    expect(storage.signedUrl).toHaveBeenCalledWith(KEY.join('/'), 30);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=6');
  });

  it('clamps a ttl configured outside the signing window', async () => {
    signedUrlTtl = 86_400;
    await controller().serve(KEY, res as unknown as Response);
    expect(storage.signedUrl).toHaveBeenCalledWith(KEY.join('/'), 3600);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=720');
  });

  it('redirects a render artifact written by the worker', async () => {
    await controller().serve(['renders', '66666666-6666-4666-8666-666666666666', 'meta.mp4'], res as unknown as Response);
    expect(storage.signedUrl).toHaveBeenCalledWith('renders/66666666-6666-4666-8666-666666666666/meta.mp4', 300);
  });

  it('accepts the key as a plain string', async () => {
    await controller().serve('cover-77777777-7777-4777-8777-777777777777.webp', res as unknown as Response);
    expect(storage.signedUrl).toHaveBeenCalledWith('cover-77777777-7777-4777-8777-777777777777.webp', 300);
  });

  it('answers 404 when the object is not in the bucket', async () => {
    storage.exists.mockResolvedValueOnce(false);
    await expect(controller().serve(KEY, res as unknown as Response)).rejects.toThrow(/não encontrado/);
    expect(storage.signedUrl).not.toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
  });

  it('answers 404 on the disk driver so the static middleware keeps serving the file', async () => {
    storage.driver = 'local';
    await expect(controller().serve(KEY, res as unknown as Response)).rejects.toThrow(/não encontrado/);
    expect(storage.exists).not.toHaveBeenCalled();
  });

  it('refuses a key that tries to escape the bucket prefix', async () => {
    await expect(controller().serve(['..', 'secret.webp'], res as unknown as Response)).rejects.toThrow(
      /Chave de arquivo inválida/,
    );
    expect(storage.exists).not.toHaveBeenCalled();
  });

  it('answers 404 for an empty key', async () => {
    await expect(controller().serve('', res as unknown as Response)).rejects.toThrow(/não encontrado/);
  });
});
