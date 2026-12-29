import { ForbiddenException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LinksService, premiumLinkVisualChanges } from './links.service.js';

const current = {
  tileSize: 'S',
  coverUrl: null,
  coverType: null,
  coverMuted: true,
};

describe('mudancas visuais de telinha', () => {
  it('nao cobra premium para os campos basicos do link', () => {
    expect(premiumLinkVisualChanges({}, current)).toEqual([]);
    expect(premiumLinkVisualChanges({ coverUrl: null }, { ...current, coverUrl: 'https://x/a.webp' })).toEqual([]);
  });

  it('marca capa e tamanho da telinha como premium', () => {
    expect(premiumLinkVisualChanges({ coverUrl: 'https://cdn.exemplo/a.webp' }, current)).toContain('coverUrl');
    expect(premiumLinkVisualChanges({ tileSize: 'L' }, current)).toContain('tileSize');
  });
});

describe('LinksService.update com o teste expirado', () => {
  const profile = { id: 'profile-1' };
  const link = { id: 'link-1', profileId: 'profile-1', platform: 'INSTAGRAM', url: 'https://instagram.com/a', handle: 'a', label: null, isActive: true, ...current };

  let prisma: { profile: { findUnique: ReturnType<typeof vi.fn> }; link: { findFirst: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> } };
  let entitlements: { assert: ReturnType<typeof vi.fn> };
  let links: LinksService;

  beforeEach(() => {
    prisma = {
      profile: { findUnique: vi.fn().mockResolvedValue(profile) },
      link: { findFirst: vi.fn().mockResolvedValue(link), update: vi.fn().mockResolvedValue(link) },
    };
    entitlements = { assert: vi.fn().mockRejectedValue(new ForbiddenException('Seu período de teste terminou.')) };
    links = new LinksService(
      prisma as never,
      { fetchPreview: vi.fn().mockResolvedValue(null) } as never,
      { claudeEnabled: false } as never,
      { save: vi.fn(), saveFromLink: vi.fn() } as never,
      { check: vi.fn(async () => ({ status: 'FOUND', exists: true })) } as never,
      { flagged: vi.fn(async () => false), enabled: false } as never,
      { assertCanAddLink: vi.fn(), assertActive: vi.fn() } as never,
      entitlements as never,
      { queue: vi.fn() } as never,
      { fetch: vi.fn().mockResolvedValue(null) } as never,
    );
  });

  it('recusa trocar a capa da telinha', async () => {
    await expect(links.update('user-1', 'link-1', { coverUrl: 'https://cdn.exemplo/nova.webp' })).rejects.toThrow(ForbiddenException);
    expect(entitlements.assert).toHaveBeenCalledWith('user-1', 'VISUAL_EDITING');
    expect(prisma.link.update).not.toHaveBeenCalled();
  });

  it('deixa renomear o link sem assinatura', async () => {
    await expect(links.update('user-1', 'link-1', { label: 'Meu Instagram' })).resolves.toBeTruthy();
    expect(entitlements.assert).not.toHaveBeenCalled();
    expect(prisma.link.update).toHaveBeenCalled();
  });
});
