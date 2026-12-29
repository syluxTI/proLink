import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { TrailerLibraryService } from './trailer-library.service.js';
import type { TrailerScript } from './trailer.schema.js';

const OWNER = '11111111-1111-4111-8111-111111111111';
const LINK = '22222222-2222-4222-8222-222222222222';
const ASSET = '33333333-3333-4333-8333-333333333333';

const script = {
  mood: 'hype',
  palette: ['#0066ff', '#5e5ce6', '#ff2d55'],
  headline: 'Olha isso',
  tagline: 'Agora vai',
  hashtags: [],
  scenes: [
    { kind: 'title', text: 'Olha isso', sub: null, items: null, value: null, emoji: null, media: null, mediaFit: null, durationMs: 7500 },
    { kind: 'cta', text: 'Ver mais', sub: null, items: null, value: null, emoji: null, media: null, mediaFit: null, durationMs: 7500 },
  ],
} as unknown as TrailerScript;

const origin = { id: LINK, platform: 'INSTAGRAM' as const, label: 'Meu perfil', handle: 'eu', url: 'https://instagram.com/eu' };

describe('TrailerLibraryService', () => {
  let prisma: {
    trailerAsset: {
      findMany: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
    };
    link: { findFirst: ReturnType<typeof vi.fn> };
    linkTrailer: { findMany: ReturnType<typeof vi.fn>; upsert: ReturnType<typeof vi.fn> };
  };
  let service: TrailerLibraryService;

  beforeEach(() => {
    prisma = {
      trailerAsset: {
        findMany: vi.fn(async () => []),
        findFirst: vi.fn(async () => null),
        create: vi.fn(async () => ({ id: ASSET })),
        update: vi.fn(async () => ({ id: ASSET })),
        deleteMany: vi.fn(async () => ({ count: 1 })),
      },
      link: { findFirst: vi.fn(async () => ({ id: LINK })) },
      linkTrailer: { findMany: vi.fn(async () => []), upsert: vi.fn(async () => ({})) },
    };
    service = new TrailerLibraryService(prisma as unknown as PrismaService);
  });

  it('guarda o trailer gerado na galeria do dono', async () => {
    await service.save(OWNER, origin, { source: 'claude', model: 'opus', notes: null, script });
    expect(prisma.trailerAsset.create).toHaveBeenCalledTimes(1);
    const data = prisma.trailerAsset.create.mock.calls[0]![0].data;
    expect(data).toMatchObject({ userId: OWNER, linkId: LINK, platform: 'INSTAGRAM', source: 'claude' });
  });

  it('nao duplica quando o mesmo roteiro ja esta guardado', async () => {
    prisma.trailerAsset.findMany.mockResolvedValue([{ id: ASSET, script: JSON.parse(JSON.stringify(script)) }]);
    const id = await service.save(OWNER, origin, { source: 'claude', model: 'opus', notes: 'oi', script });
    expect(id).toBe(ASSET);
    expect(prisma.trailerAsset.create).not.toHaveBeenCalled();
    expect(prisma.trailerAsset.update).toHaveBeenCalledWith({ where: { id: ASSET }, data: expect.objectContaining({ notes: 'oi' }) });
  });

  it('marca como aplicado o item que o link esta usando', async () => {
    prisma.trailerAsset.findMany.mockResolvedValue([
      {
        id: ASSET,
        linkId: LINK,
        platform: 'INSTAGRAM',
        label: 'Meu perfil',
        handle: 'eu',
        url: origin.url,
        source: 'claude',
        model: 'opus',
        notes: null,
        script: JSON.parse(JSON.stringify(script)),
        createdAt: new Date('2026-12-20T12:00:00.000Z'),
      },
    ]);
    prisma.linkTrailer.findMany.mockResolvedValue([{ linkId: LINK, script: JSON.parse(JSON.stringify(script)) }]);
    const page = await service.list(OWNER, {});
    expect(page.items).toHaveLength(1);
    expect(page.items[0]!.attached).toBe(true);
    expect(page.items[0]!.linkExists).toBe(true);
  });

  it('reaplica o trailer guardado no link de origem', async () => {
    prisma.trailerAsset.findFirst.mockResolvedValue({
      id: ASSET,
      linkId: LINK,
      platform: 'INSTAGRAM',
      label: null,
      handle: null,
      url: null,
      source: 'claude',
      model: 'opus',
      notes: null,
      script: JSON.parse(JSON.stringify(script)),
      createdAt: new Date('2026-12-20T12:00:00.000Z'),
    });
    await service.apply(OWNER, ASSET);
    expect(prisma.linkTrailer.upsert).toHaveBeenCalledTimes(1);
    const call = prisma.linkTrailer.upsert.mock.calls[0]![0];
    expect(call.where).toEqual({ linkId: LINK });
    expect(call.update).toMatchObject({ status: 'READY', source: 'claude' });
  });

  it('recusa reaplicar trailer de link apagado', async () => {
    prisma.trailerAsset.findFirst.mockResolvedValue({
      id: ASSET,
      linkId: null,
      platform: 'INSTAGRAM',
      label: null,
      handle: null,
      url: null,
      source: 'local',
      model: null,
      notes: null,
      script: JSON.parse(JSON.stringify(script)),
      createdAt: new Date('2026-12-20T12:00:00.000Z'),
    });
    await expect(service.apply(OWNER, ASSET)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.linkTrailer.upsert).not.toHaveBeenCalled();
  });

  it('nao apaga trailer de outro usuario', async () => {
    prisma.trailerAsset.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.remove(OWNER, ASSET)).rejects.toBeInstanceOf(NotFoundException);
  });
});
