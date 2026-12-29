import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Readable } from 'node:stream';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { StorageService } from '../storage/storage.types.js';
import { GalleryService } from './gallery.service.js';

const OWNER = '44444444-4444-4444-8444-444444444444';
const INTRUDER = '55555555-5555-4555-8555-555555555555';

function asset(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    kind: 'IMAGE',
    source: 'UPLOAD',
    storageKey: `users/${OWNER}/image/${id}.webp`,
    thumbnailKey: `users/${OWNER}/image/${id}-thumb.webp`,
    mimeType: 'image/webp',
    bytes: 1234,
    width: 800,
    height: 600,
    durationMs: null,
    originalName: 'foto final.png',
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    generation: null,
    ...overrides,
  };
}

describe('GalleryService', () => {
  let prisma: {
    mediaAsset: {
      findMany: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
    };
    profile: { findUnique: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
    user: { updateMany: ReturnType<typeof vi.fn> };
    link: { updateMany: ReturnType<typeof vi.fn> };
    linkTrailer: { findMany: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
    trailerAsset: { findMany: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
    $transaction: ReturnType<typeof vi.fn>;
  };
  let storage: {
    driver: 'local' | 's3';
    signedUrl: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
    put: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    exists: ReturnType<typeof vi.fn>;
    publicUrl: ReturnType<typeof vi.fn>;
  };
  let service: GalleryService;

  beforeEach(() => {
    prisma = {
      mediaAsset: {
        findMany: vi.fn(async () => []),
        findFirst: vi.fn(async () => null),
        deleteMany: vi.fn(async () => ({ count: 1 })),
      },
      profile: { findUnique: vi.fn(async () => null), update: vi.fn(async () => ({})) },
      user: { updateMany: vi.fn(async () => ({ count: 0 })) },
      link: { updateMany: vi.fn(async () => ({ count: 0 })) },
      linkTrailer: { findMany: vi.fn(async () => []), update: vi.fn(async () => ({})) },
      trailerAsset: { findMany: vi.fn(async () => []), update: vi.fn(async () => ({})) },
      $transaction: vi.fn(async (run: (tx: unknown) => Promise<unknown>) => run(prisma)),
    };
    storage = {
      driver: 'local',
      signedUrl: vi.fn(async (key: string) => `/api/uploads/${key}`),
      get: vi.fn(async () => ({ body: Readable.from(['bytes']), contentType: 'image/webp', bytes: 5 })),
      put: vi.fn(),
      delete: vi.fn(),
      exists: vi.fn(async () => true),
      publicUrl: vi.fn((key: string) => `/api/uploads/${key}`),
    };
    service = new GalleryService(prisma as unknown as PrismaService, storage as unknown as StorageService);
  });

  it('always scopes the listing to the caller', async () => {
    await service.list(OWNER, { kind: 'VIDEO' });
    expect(prisma.mediaAsset.findMany.mock.calls[0]?.[0]).toMatchObject({
      where: { userId: OWNER, deletedAt: null, kind: 'VIDEO' },
    });
  });

  it('never leaks the raw storage key in the listing payload', async () => {
    prisma.mediaAsset.findMany.mockResolvedValue([asset('a')]);
    const page = await service.list(OWNER, {});
    expect(Object.keys(page.items[0] ?? {})).not.toContain('storageKey');
    expect(Object.keys(page.items[0] ?? {})).not.toContain('thumbnailKey');
    expect(page.items[0]?.thumbnailUrl).toContain('-thumb.webp');
  });

  it('paginates with a cursor and only returns one when there is more', async () => {
    prisma.mediaAsset.findMany.mockResolvedValue(Array.from({ length: 3 }, (_, i) => asset(`a${i}`)));
    const page = await service.list(OWNER, { limit: 2 });

    expect(prisma.mediaAsset.findMany.mock.calls[0]?.[0]).toMatchObject({ take: 3 });
    expect(page.items).toHaveLength(2);
    expect(page.nextCursor).toBe('a1');

    prisma.mediaAsset.findMany.mockResolvedValue([asset('a0')]);
    const last = await service.list(OWNER, { limit: 2, cursor: 'a1' });
    expect(prisma.mediaAsset.findMany.mock.calls[1]?.[0]).toMatchObject({ cursor: { id: 'a1' }, skip: 1 });
    expect(last.nextCursor).toBeNull();
  });

  it('clamps the page size', async () => {
    await service.list(OWNER, { limit: 9999 });
    expect(prisma.mediaAsset.findMany.mock.calls[0]?.[0]).toMatchObject({ take: 61 });
    await service.list(OWNER, {});
    expect(prisma.mediaAsset.findMany.mock.calls[1]?.[0]).toMatchObject({ take: 25 });
  });

  it('exposes the generation status when the asset came from a job', async () => {
    prisma.mediaAsset.findMany.mockResolvedValue([
      asset('a', { source: 'AI', generation: { id: 'job-1', status: 'COMPLETED', error: null, prompt: 'um gato' } }),
    ]);
    const page = await service.list(OWNER, {});
    expect(page.items[0]).toMatchObject({ generationId: 'job-1', generationStatus: 'COMPLETED' });
  });

  it('404s on an asset owned by somebody else (IDOR)', async () => {
    prisma.mediaAsset.findFirst.mockResolvedValue(null);
    await expect(service.detail(INTRUDER, 'a')).rejects.toThrow(/não encontrado/);
    expect(prisma.mediaAsset.findFirst.mock.calls[0]?.[0]).toMatchObject({
      where: { id: 'a', userId: INTRUDER, deletedAt: null },
    });
  });

  it('404s on download of an asset owned by somebody else', async () => {
    prisma.mediaAsset.findFirst.mockResolvedValue(null);
    await expect(service.download(INTRUDER, 'a')).rejects.toThrow(/não encontrado/);
    expect(storage.get).not.toHaveBeenCalled();
  });

  it('streams the file on the local driver with a sanitized file name', async () => {
    prisma.mediaAsset.findFirst.mockResolvedValue(asset('a'));
    const result = await service.download(OWNER, 'a');
    expect(result).toMatchObject({ mode: 'stream', contentType: 'image/webp', fileName: 'foto-final.png' });
    expect(storage.get).toHaveBeenCalledWith(`users/${OWNER}/image/a.webp`);
  });

  it('returns a short lived signed url on the s3 driver', async () => {
    storage.driver = 's3';
    storage.signedUrl.mockResolvedValue('https://signed.example/a?sig=1');
    prisma.mediaAsset.findFirst.mockResolvedValue(asset('a', { originalName: null }));

    const result = await service.download(OWNER, 'a');
    expect(result).toMatchObject({ mode: 'url', url: 'https://signed.example/a?sig=1', expiresInSeconds: 300 });
    expect(storage.signedUrl).toHaveBeenCalledWith(`users/${OWNER}/image/a.webp`, 300, 'a.webp');
    expect(storage.get).not.toHaveBeenCalled();
  });

  it('downloads fine for a user with no subscription: no plan is ever read', async () => {
    prisma.mediaAsset.findFirst.mockResolvedValue(asset('a'));
    await service.download(OWNER, 'a');
    await service.list(OWNER, {});
    expect(Object.keys(prisma)).not.toContain('subscription');
  });

  describe('usage and removal', () => {
    const KEY = `users/${OWNER}/image/a.webp`;
    const URL = `/api/uploads/${KEY}`;
    const inUse = () => ({
      id: 'profile-1',
      avatarUrl: URL,
      background: { style: 'IMAGE', colors: ['#000000'], imageUrl: URL, overlay: 0.2, angle: 160 },
      layout: {
        hero: { imageUrl: URL, scale: 1 },
        slots: [
          { id: 's1', platform: 'INSTAGRAM', source: 'IMAGE', mediaUrl: URL },
          { id: 's2', platform: null, source: 'IMAGE', mediaUrl: '/api/uploads/other.webp' },
        ],
      },
      user: { avatarUrl: null },
      links: [{ coverUrl: URL, trailer: { script: { scenes: [{ kind: 'title', media: URL, mediaFit: 'cover' }] } } }],
    });

    it('tells where on the page each asset is in use', async () => {
      prisma.mediaAsset.findMany.mockResolvedValue([asset('a'), asset('b')]);
      prisma.profile.findUnique.mockResolvedValue(inUse());
      const page = await service.list(OWNER, {});
      expect(page.items[0]?.usedIn).toEqual(['AVATAR', 'BACKGROUND', 'HERO', 'SLOT', 'COVER', 'TRAILER']);
      expect(page.items[1]?.usedIn).toEqual([]);
      expect(prisma.profile.findUnique.mock.calls[0]?.[0]).toMatchObject({ where: { userId: OWNER } });
    });

    it('deletes the row and both files of the caller own asset', async () => {
      prisma.mediaAsset.findFirst.mockResolvedValue(asset('a'));
      const result = await service.remove(OWNER, 'a');

      expect(prisma.mediaAsset.findFirst.mock.calls[0]?.[0]).toMatchObject({ where: { id: 'a', userId: OWNER, deletedAt: null } });
      expect(prisma.mediaAsset.deleteMany).toHaveBeenCalledWith({ where: { id: 'a', userId: OWNER } });
      expect(storage.delete).toHaveBeenCalledWith(KEY);
      expect(storage.delete).toHaveBeenCalledWith(`users/${OWNER}/image/a-thumb.webp`);
      expect(result).toMatchObject({ id: 'a', unlinked: [] });
    });

    it('unlinks the asset from every place of the page before deleting it', async () => {
      prisma.mediaAsset.findFirst.mockResolvedValue(asset('a'));
      prisma.profile.findUnique.mockResolvedValue(inUse());
      prisma.link.updateMany.mockResolvedValue({ count: 1 });
      prisma.linkTrailer.findMany.mockResolvedValue([
        { id: 't1', script: { scenes: [{ kind: 'title', media: URL, mediaFit: 'cover' }] } },
        { id: 't2', script: { scenes: [{ kind: 'title', media: null, mediaFit: null }] } },
      ]);

      const result = await service.remove(OWNER, 'a');

      expect(result.unlinked.sort()).toEqual(['AVATAR', 'BACKGROUND', 'COVER', 'HERO', 'SLOT', 'TRAILER']);
      const data = prisma.profile.update.mock.calls[0]?.[0].data;
      expect(data.avatarUrl).toBeNull();
      expect(data.background).toMatchObject({ style: 'AURORA', imageUrl: null, colors: ['#000000'] });
      expect(data.layout.hero.imageUrl).toBeNull();
      expect(data.layout.slots.map((slot: { mediaUrl: string | null }) => slot.mediaUrl)).toEqual([null, '/api/uploads/other.webp']);
      expect(prisma.link.updateMany).toHaveBeenCalledWith({
        where: { profileId: 'profile-1', coverUrl: { contains: KEY } },
        data: { coverUrl: null, coverType: 'IMAGE', coverMuted: true },
      });
      expect(prisma.user.updateMany.mock.calls[0]?.[0]).toMatchObject({ where: { id: OWNER, avatarUrl: { contains: KEY } } });
      expect(prisma.linkTrailer.update).toHaveBeenCalledTimes(1);
      expect(prisma.linkTrailer.update.mock.calls[0]?.[0]).toMatchObject({
        where: { id: 't1' },
        data: { script: { scenes: [{ kind: 'title', media: null, mediaFit: null }] } },
      });
    });

    it('404s the removal of an asset owned by somebody else and touches nothing', async () => {
      prisma.mediaAsset.findFirst.mockResolvedValue(null);
      await expect(service.remove(INTRUDER, 'a')).rejects.toThrow(/não encontrado/);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(storage.delete).not.toHaveBeenCalled();
    });

    it('keeps the files when the row was not deleted', async () => {
      prisma.mediaAsset.findFirst.mockResolvedValue(asset('a'));
      prisma.mediaAsset.deleteMany.mockResolvedValue({ count: 0 });
      await expect(service.remove(OWNER, 'a')).rejects.toThrow(/não encontrado/);
      expect(storage.delete).not.toHaveBeenCalled();
    });

    it('still answers when the storage cleanup fails', async () => {
      prisma.mediaAsset.findFirst.mockResolvedValue(asset('a'));
      storage.delete.mockRejectedValue(new Error('bucket offline'));
      await expect(service.remove(OWNER, 'a')).resolves.toMatchObject({ id: 'a' });
    });
  });

  it('has no thumbnail url for a video without a poster', async () => {
    prisma.mediaAsset.findMany.mockResolvedValue([
      asset('v', { kind: 'VIDEO', thumbnailKey: null, mimeType: 'video/mp4', durationMs: 8000 }),
    ]);
    const page = await service.list(OWNER, {});
    expect(page.items[0]).toMatchObject({ thumbnailUrl: null, hasThumbnail: false, durationMs: 8000 });
  });
});
