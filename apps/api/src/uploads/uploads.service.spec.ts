import { beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import type { AppEnv } from '../config/env.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { StorageService } from '../storage/storage.types.js';
import { MAX_IMAGE_BYTES, UploadsService } from './uploads.service.js';

vi.mock('./media-probe.js', () => ({
  probeVideo: vi.fn(async () => ({ container: 'mp4', durationSeconds: 8 })),
  extractVideoPoster: vi.fn(async () => null),
}));

const { probeVideo, extractVideoPoster } = await import('./media-probe.js');

const USER = '66666666-6666-4666-8666-666666666666';

const env = { apiPrefix: 'api', uploadsDir: './uploads' } as unknown as AppEnv;

async function pngOf(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: 10, g: 120, b: 200 } } })
    .png()
    .toBuffer();
}

describe('UploadsService', () => {
  let storage: {
    driver: 'local' | 's3';
    put: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    signedUrl: ReturnType<typeof vi.fn>;
    exists: ReturnType<typeof vi.fn>;
    publicUrl: ReturnType<typeof vi.fn>;
  };
  let prisma: { mediaAsset: { create: ReturnType<typeof vi.fn> } };
  let service: UploadsService;

  beforeEach(() => {
    vi.mocked(probeVideo).mockResolvedValue({ container: 'mp4', durationSeconds: 8 });
    vi.mocked(extractVideoPoster).mockResolvedValue(null);
    storage = {
      driver: 'local',
      put: vi.fn(async () => undefined),
      get: vi.fn(),
      delete: vi.fn(async () => undefined),
      signedUrl: vi.fn(async (key: string) => `/api/uploads/${key}`),
      exists: vi.fn(async () => true),
      publicUrl: vi.fn((key: string) => `/api/uploads/${key}`),
    };
    prisma = { mediaAsset: { create: vi.fn(async () => ({ id: 'asset-1' })) } };
    service = new UploadsService(env, storage as unknown as StorageService, prisma as unknown as PrismaService);
  });

  it('writes the image and its thumbnail under the user prefix and registers the MediaAsset', async () => {
    const result = await service.store('cover', await pngOf(1600, 900), { userId: USER, originalName: 'capa.png' });

    expect(storage.put).toHaveBeenCalledTimes(2);
    const [mainKey] = storage.put.mock.calls[0] as [string];
    const [thumbKey] = storage.put.mock.calls[1] as [string];
    expect(mainKey).toMatch(new RegExp(`^users/${USER}/image/[0-9a-f-]{36}\\.webp$`));
    expect(thumbKey).toBe(mainKey.replace('.webp', '-thumb.webp'));

    const data = prisma.mediaAsset.create.mock.calls[0]?.[0].data;
    expect(data).toMatchObject({
      userId: USER,
      kind: 'IMAGE',
      source: 'UPLOAD',
      storageKey: mainKey,
      thumbnailKey: thumbKey,
      mimeType: 'image/webp',
      originalName: 'capa.png',
      durationMs: null,
    });
    expect(data.checksum).toMatch(/^[0-9a-f]{64}$/);
    expect(data.width).toBe(1200);
    expect(result).toMatchObject({ type: 'IMAGE', assetId: 'asset-1', url: `/api/uploads/${mainKey}` });
  });

  it('refuses something that is not an image', async () => {
    await expect(service.store('avatar', Buffer.from('not an image'), { userId: USER })).rejects.toThrow(
      /não é uma imagem válida/,
    );
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('refuses an image above the size limit before touching sharp', async () => {
    await expect(
      service.store('cover', Buffer.alloc(MAX_IMAGE_BYTES + 1), { userId: USER }),
    ).rejects.toThrow(/5 MB/);
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('refuses a user id that is not a uuid so no key can be forged', async () => {
    await expect(service.store('cover', await pngOf(100, 100), { userId: '../../root' })).rejects.toThrow(
      /Usuário inválido/,
    );
  });

  it('stores a video and leaves thumbnailKey null when ffmpeg is unavailable', async () => {
    const result = await service.storeVideo(Buffer.from('fake mp4 bytes'), { userId: USER, originalName: 'clip.mp4' });

    const [key] = storage.put.mock.calls[0] as [string];
    expect(key).toMatch(new RegExp(`^users/${USER}/video/[0-9a-f-]{36}\\.mp4$`));
    expect(storage.put).toHaveBeenCalledTimes(1);
    expect(prisma.mediaAsset.create.mock.calls[0]?.[0].data).toMatchObject({
      kind: 'VIDEO',
      source: 'UPLOAD',
      mimeType: 'video/mp4',
      thumbnailKey: null,
      durationMs: 8000,
    });
    expect(result).toMatchObject({ type: 'VIDEO', durationSeconds: 8, assetId: 'asset-1' });
  });

  it('stores a poster as the video thumbnail when ffmpeg answers', async () => {
    vi.mocked(extractVideoPoster).mockResolvedValue(await pngOf(640, 360));
    await service.storeVideo(Buffer.from('fake mp4 bytes'), { userId: USER });

    expect(storage.put).toHaveBeenCalledTimes(2);
    const [key] = storage.put.mock.calls[0] as [string];
    expect((storage.put.mock.calls[1] as [string])[0]).toBe(key.replace('.mp4', '-thumb.webp'));
    expect(prisma.mediaAsset.create.mock.calls[0]?.[0].data.thumbnailKey).toBe(key.replace('.mp4', '-thumb.webp'));
  });

  it('refuses a video longer than the limit', async () => {
    vi.mocked(probeVideo).mockResolvedValue({ container: 'mp4', durationSeconds: 42 });
    await expect(service.storeVideo(Buffer.from('x'), { userId: USER })).rejects.toThrow(/10 segundos/);
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('refuses a file that is not a recognizable video container', async () => {
    vi.mocked(probeVideo).mockResolvedValue(null);
    await expect(service.storeVideo(Buffer.from('x'), { userId: USER })).rejects.toThrow(/MP4 ou WebM/);
  });

  it('still returns the stored media when the MediaAsset write fails', async () => {
    prisma.mediaAsset.create.mockRejectedValue(new Error('db down'));
    const result = await service.store('avatar', await pngOf(300, 300), { userId: USER });
    expect(result.assetId).toBeNull();
    expect(result.type).toBe('IMAGE');
  });

  it('maps both legacy and prefixed urls back to a storage key', () => {
    expect(service.storageKeyFromUrl(`/api/uploads/users/${USER}/image/${USER}.webp`)).toBe(
      `users/${USER}/image/${USER}.webp`,
    );
    expect(service.storageKeyFromUrl('/api/uploads/cover-66666666-6666-4666-8666-666666666666.webp')).toBe(
      'cover-66666666-6666-4666-8666-666666666666.webp',
    );
    expect(service.storageKeyFromUrl('/api/uploads/../../etc/passwd')).toBeNull();
    expect(service.storageKeyFromUrl(null)).toBeNull();
  });

  it('maps the absolute api route and the direct bucket url back to the same key', () => {
    const key = `users/${USER}/image/${USER}.webp`;
    expect(service.storageKeyFromUrl(`https://loopgate.sylux.com.br/api/uploads/${key}`)).toBe(key);
    expect(service.storageKeyFromUrl(`https://files-xyxhbn6wpobei6k-luw.t3.storageapi.dev/${key}`)).toBe(key);
    expect(service.storageKeyFromUrl(`https://cdn.loopgate.com.br/${key}?v=2`)).toBe(key);
    expect(
      service.storageKeyFromUrl('https://loopgate.sylux.com.br/api/uploads/avatar-66666666-6666-4666-8666-666666666666.webp'),
    ).toBe('avatar-66666666-6666-4666-8666-666666666666.webp');
  });

  it('stores whatever url the driver considers stable', async () => {
    storage.publicUrl.mockImplementation((key: string) => `https://loopgate.sylux.com.br/api/uploads/${key}`);
    const result = await service.store('avatar', await pngOf(300, 300), { userId: USER });
    expect(result.url).toMatch(/^https:\/\/loopgate\.sylux\.com\.br\/api\/uploads\/users\//);
    expect(result.url).not.toContain('X-Amz-Signature');
  });

  it('deletes through the storage driver', async () => {
    await service.remove(`/api/uploads/users/${USER}/image/${USER}.webp`);
    expect(storage.delete).toHaveBeenCalledWith(`users/${USER}/image/${USER}.webp`);
  });
});
