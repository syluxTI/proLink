import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_ICONS, SocialIconsService } from './social-icons.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { EntitlementsService } from '../billing/entitlements.service.js';
import type { Platform } from '../generated/prisma/enums.js';
import { SOCIAL_ICON_URL_PATTERN } from './social-icon-url.js';

const USER = '44444444-4444-4444-8444-444444444444';
const PROFILE = 'profile-1';
const LONG_URL = `https://exemplo.com/${'a'.repeat(300)}`;

interface Row {
  id: string;
  profileId: string;
  platform: Platform;
  url: string;
  position: number;
}

type Where = { id?: string; profileId?: string; position?: { gt?: number } };

function matches(row: Row, where: Where | undefined): boolean {
  if (!where) return true;
  if (where.id !== undefined && row.id !== where.id) return false;
  if (where.profileId !== undefined && row.profileId !== where.profileId) return false;
  if (where.position?.gt !== undefined && !(row.position > where.position.gt)) return false;
  return true;
}

function sortRows(rows: Row[], orderBy: { position?: 'asc' | 'desc' } | undefined): Row[] {
  if (orderBy?.position === 'desc') return [...rows].sort((a, b) => b.position - a.position);
  return [...rows].sort((a, b) => a.position - b.position);
}

function fakePrisma(seed: Row[], profile: { id: string } | null) {
  let rows = [...seed];
  let serial = seed.length;
  const client = {
    profile: { findUnique: vi.fn(async () => profile) },
    socialIcon: {
      findMany: vi.fn(async (args: { where?: Where; orderBy?: { position?: 'asc' | 'desc' } }) =>
        sortRows(
          rows.filter((row) => matches(row, args.where)),
          args.orderBy,
        ).map((row) => ({ ...row })),
      ),
      findFirst: vi.fn(async (args: { where?: Where; orderBy?: { position?: 'asc' | 'desc' } }) => {
        const found = sortRows(
          rows.filter((row) => matches(row, args.where)),
          args.orderBy,
        )[0];
        return found ? { ...found } : null;
      }),
      count: vi.fn(async (args: { where?: Where }) => rows.filter((row) => matches(row, args.where)).length),
      create: vi.fn(async (args: { data: Omit<Row, 'id'> }) => {
        serial += 1;
        const created: Row = { id: `icon-${serial}`, ...args.data };
        rows.push(created);
        return { ...created };
      }),
      update: vi.fn(async (args: { where: Where; data: Partial<Row> }) => {
        const target = rows.find((row) => matches(row, args.where));
        if (!target) throw new Error('row not found');
        Object.assign(target, args.data);
        return { ...target };
      }),
      updateMany: vi.fn(async (args: { where?: Where; data: { position?: { decrement?: number } } }) => {
        const targets = rows.filter((row) => matches(row, args.where));
        for (const row of targets) {
          if (args.data.position?.decrement !== undefined) row.position -= args.data.position.decrement;
        }
        return { count: targets.length };
      }),
      delete: vi.fn(async (args: { where: Where }) => {
        const target = rows.find((row) => matches(row, args.where));
        rows = rows.filter((row) => row !== target);
        return target ? { ...target } : null;
      }),
    },
    $transaction: vi.fn(async (arg: unknown) =>
      typeof arg === 'function' ? (arg as (tx: unknown) => Promise<unknown>)(client) : Promise.all(arg as Promise<unknown>[]),
    ),
  };
  return client;
}

function seeded(count: number): Row[] {
  return Array.from({ length: count }, (_value, index) => ({
    id: `icon-${index + 1}`,
    profileId: PROFILE,
    platform: 'INSTAGRAM' as Platform,
    url: `https://instagram.com/user${index + 1}`,
    position: index,
  }));
}

async function build(seed: Row[], profile: { id: string } | null = { id: PROFILE }) {
  const prisma = fakePrisma(seed, profile);
  const entitlements = { assert: vi.fn(async () => undefined), state: vi.fn() };
  const moduleRef = await Test.createTestingModule({
    providers: [
      SocialIconsService,
      { provide: PrismaService, useValue: prisma },
      { provide: EntitlementsService, useValue: entitlements },
    ],
  }).compile();
  return { icons: moduleRef.get(SocialIconsService), prisma, entitlements };
}

describe('SocialIconsService', () => {
  let icons: SocialIconsService;
  let prisma: ReturnType<typeof fakePrisma>;
  let entitlements: { assert: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    ({ icons, prisma, entitlements } = await build([]));
  });

  it('creates an icon and returns the updated list', async () => {
    const list = await icons.create(USER, { platform: 'INSTAGRAM', url: 'https://instagram.com/ana' });
    expect(list).toEqual([
      expect.objectContaining({ platform: 'INSTAGRAM', url: 'https://instagram.com/ana', position: 0 }),
    ]);
    expect(entitlements.assert).not.toHaveBeenCalled();
  });

  it('lists the icons ordered by position', async () => {
    ({ icons, entitlements } = await build(seeded(3)));
    const list = await icons.list(USER);
    expect(list.map((icon) => icon.position)).toEqual([0, 1, 2]);
    expect(list.map((icon) => icon.id)).toEqual(['icon-1', 'icon-2', 'icon-3']);
    expect(entitlements.assert).not.toHaveBeenCalled();
  });

  it('refuses the seventh icon with a clear message', async () => {
    ({ icons, prisma, entitlements } = await build(seeded(MAX_ICONS)));
    await expect(icons.create(USER, { platform: 'TIKTOK', url: 'https://tiktok.com/@ana' })).rejects.toThrow(
      `You can have at most ${MAX_ICONS} social icons`,
    );
    expect(prisma.socialIcon.create).not.toHaveBeenCalled();
    expect(entitlements.assert).not.toHaveBeenCalled();
  });

  it('refuses a url that is not http, https or mailto', async () => {
    for (const url of ['javascript:alert(1)', 'data:text/html,<script>', '', '   ', LONG_URL]) {
      await expect(icons.create(USER, { platform: 'WEBSITE', url })).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(prisma.socialIcon.create).not.toHaveBeenCalled();
  });

  it('accepts a mailto url', async () => {
    const list = await icons.create(USER, { platform: 'EMAIL', url: 'mailto:ana@exemplo.com' });
    expect(list[0]).toEqual(expect.objectContaining({ platform: 'EMAIL', url: 'mailto:ana@exemplo.com' }));
  });

  it('updates the platform and the url', async () => {
    ({ icons, entitlements } = await build(seeded(2)));
    const list = await icons.update(USER, 'icon-2', { platform: 'TIKTOK', url: 'https://tiktok.com/@ana' });
    expect(list[1]).toEqual(
      expect.objectContaining({ id: 'icon-2', platform: 'TIKTOK', url: 'https://tiktok.com/@ana', position: 1 }),
    );
    expect(entitlements.assert).not.toHaveBeenCalled();
  });

  it('refuses to update an icon of another profile', async () => {
    ({ icons } = await build(seeded(2)));
    await expect(icons.update(USER, 'icon-9', { url: 'https://instagram.com/outra' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('removes an icon and closes the gap in the positions', async () => {
    ({ icons, entitlements } = await build(seeded(4)));
    const list = await icons.remove(USER, 'icon-2');
    expect(list.map((icon) => [icon.id, icon.position])).toEqual([
      ['icon-1', 0],
      ['icon-3', 1],
      ['icon-4', 2],
    ]);
    expect(entitlements.assert).not.toHaveBeenCalled();
  });

  it('reorders the icons by the ids it receives', async () => {
    ({ icons, entitlements } = await build(seeded(3)));
    const list = await icons.reorder(USER, { ids: ['icon-3', 'icon-1', 'icon-2'] });
    expect(list.map((icon) => icon.id)).toEqual(['icon-3', 'icon-1', 'icon-2']);
    expect(list.map((icon) => icon.position)).toEqual([0, 1, 2]);
    expect(entitlements.assert).not.toHaveBeenCalled();
  });

  it('refuses a reorder that does not carry every icon exactly once', async () => {
    ({ icons } = await build(seeded(3)));
    await expect(icons.reorder(USER, { ids: ['icon-1', 'icon-1', 'icon-2'] })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(icons.reorder(USER, { ids: ['icon-1', 'icon-2'] })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('answers 404 while there is no profile', async () => {
    ({ icons, entitlements } = await build(seeded(0), null));
    await expect(icons.list(USER)).rejects.toBeInstanceOf(NotFoundException);
    await expect(icons.create(USER, { platform: 'INSTAGRAM', url: 'https://instagram.com/ana' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(icons.update(USER, 'icon-1', { url: 'https://instagram.com/ana' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(icons.remove(USER, 'icon-1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(icons.reorder(USER, { ids: ['icon-1'] })).rejects.toBeInstanceOf(NotFoundException);
    expect(entitlements.assert).not.toHaveBeenCalled();
  });
});

describe('SOCIAL_ICON_URL_PATTERN', () => {
  it('accepts the shapes the dashboard builds', () => {
    for (const url of ['https://instagram.com/ana', 'http://exemplo.com', 'mailto:ana@exemplo.com']) {
      expect(SOCIAL_ICON_URL_PATTERN.test(url)).toBe(true);
    }
  });

  it('rejects every other scheme', () => {
    for (const url of ['javascript:alert(1)', 'data:text/html,<script>', 'ftp://exemplo.com', '', 'instagram.com/ana']) {
      expect(SOCIAL_ICON_URL_PATTERN.test(url)).toBe(false);
    }
  });
});
