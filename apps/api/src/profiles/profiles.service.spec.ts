import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NEW_PROFILE_VISUALS,
  ProfilesService,
  isBlankLayout,
  premiumVisualChanges,
  type CurrentVisuals,
} from './profiles.service.js';
import type { BackgroundDto, LayoutDto, UpdateProfileDto } from './dto/profile.dto.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { EntitlementsService } from '../billing/entitlements.service.js';

const USER = '33333333-3333-4333-8333-333333333333';

function background(overrides: Partial<BackgroundDto> = {}): BackgroundDto {
  return { style: 'SOLID', colors: ['#101010'], overlay: 0.35, angle: 160, ...overrides } as BackgroundDto;
}

function layout(overrides: Partial<LayoutDto> = {}): LayoutDto {
  return {
    hero: { imageUrl: null, scale: 1, offsetX: 0, offsetY: 0, shadow: 0.4 },
    title: { text: '', preset: 'display-tight', color: '#FFFFFF', accent: '#0066FF' },
    icons: { background: 'rgba(255,255,255,0.1)', fill: '#FFFFFF', shape: 'SQUIRCLE', outline: true, items: [] },
    slots: [{ id: 'slot-abc123', platform: null, source: 'AI', mediaUrl: null }],
    ...overrides,
  } as LayoutDto;
}

function asJson(value: unknown): CurrentVisuals['layout'] {
  return JSON.parse(JSON.stringify(value)) as CurrentVisuals['layout'];
}

function stored(overrides: Partial<CurrentVisuals> = {}): CurrentVisuals {
  return { theme: 'DARK', accentColor: '#0066FF', background: null, layout: null, ...overrides };
}

describe('premiumVisualChanges', () => {
  it('lets a free account repaint the background colors on the Perfil tab', () => {
    const current = stored({ background: { style: 'SOLID', colors: ['#101010'], imageUrl: null, overlay: 0.35, angle: 160 } });
    expect(premiumVisualChanges({ background: background({ colors: ['#FF2D55', '#1C1C1E'] }) }, current)).toEqual([]);
  });

  it('lets a free account repaint the colors of the gradient it already has', () => {
    const current = stored({ background: { style: 'AURORA', colors: ['#0A84FF'], imageUrl: null, overlay: 0.35, angle: 160 } });
    const changes = premiumVisualChanges({ background: background({ style: 'AURORA', colors: ['#30D158'] }) }, current);
    expect(changes).toEqual([]);
  });

  it('accepts the payload the dashboard always sends, with theme, accent and layout unchanged', () => {
    const current = stored({ layout: asJson(layout()) });
    const dto: UpdateProfileDto = {
      theme: 'DARK',
      accentColor: '#0066ff',
      background: background({ style: 'AURORA', colors: ['#0066FF', '#5E5CE6', '#000000'] }),
      layout: layout(),
    };
    expect(premiumVisualChanges(dto, current)).toEqual([]);
  });

  it('blocks a background style change away from SOLID', () => {
    const current = stored({ background: { style: 'SOLID', colors: ['#101010'], imageUrl: null, overlay: 0.35, angle: 160 } });
    expect(premiumVisualChanges({ background: background({ style: 'CYBERPUNK' }) }, current)).toContain('background.style');
  });

  it('lets anyone fall back to a solid background', () => {
    const current = stored({ background: { style: 'MESH', colors: ['#101010'], imageUrl: null, overlay: 0.35, angle: 160 } });
    expect(premiumVisualChanges({ background: background({ style: 'SOLID' }) }, current)).toEqual([]);
  });

  it('blocks a background image', () => {
    const current = stored({ background: { style: 'SOLID', colors: ['#101010'], imageUrl: null, overlay: 0.35, angle: 160 } });
    const dto = { background: background({ style: 'IMAGE', imageUrl: 'https://cdn.exemplo/bg.webp' }) };
    expect(premiumVisualChanges(dto, current)).toEqual(
      expect.arrayContaining(['background.style', 'background.imageUrl']),
    );
  });

  it('blocks a theme change', () => {
    expect(premiumVisualChanges({ theme: 'LIGHT' }, stored())).toEqual(['theme']);
  });

  it('blocks an accent color change but ignores casing', () => {
    expect(premiumVisualChanges({ accentColor: '#FF2D55' }, stored())).toEqual(['accentColor']);
    expect(premiumVisualChanges({ accentColor: '#0066ff' }, stored())).toEqual([]);
  });

  it('blocks a layout that adds a hero photo, a title, icons or slot media', () => {
    expect(premiumVisualChanges({ layout: layout({ title: { text: 'Ana', preset: 'display-tight', color: '#FFFFFF', accent: '#0066FF' } } as Partial<LayoutDto>) }, stored())).toEqual(['layout']);
    expect(premiumVisualChanges({ layout: layout({ hero: { imageUrl: 'https://cdn.exemplo/hero.webp', scale: 1, offsetX: 0, offsetY: 0, shadow: 0.4 } } as Partial<LayoutDto>) }, stored())).toEqual(['layout']);
    expect(
      premiumVisualChanges(
        { layout: layout({ slots: [{ id: 'slot-abc123', platform: null, source: 'IMAGE', mediaUrl: 'https://cdn.exemplo/a.webp' }] } as Partial<LayoutDto>) },
        stored(),
      ),
    ).toEqual(['layout']);
  });

  it('does not treat the empty default layout as a premium change', () => {
    expect(premiumVisualChanges({ layout: layout() }, stored())).toEqual([]);
    expect(premiumVisualChanges({ layout: layout({ slots: [{ id: 'slot-other', platform: null, source: 'AI', mediaUrl: null }] } as Partial<LayoutDto>) }, stored())).toEqual([]);
  });

  it('treats a brand new profile as the app defaults', () => {
    expect(premiumVisualChanges({ theme: 'DARK', accentColor: '#0066FF' }, NEW_PROFILE_VISUALS)).toEqual([]);
    expect(premiumVisualChanges({ theme: 'LIGHT' }, NEW_PROFILE_VISUALS)).toEqual(['theme']);
  });

  it('ignores fields the payload does not carry', () => {
    expect(premiumVisualChanges({}, stored())).toEqual([]);
  });

  it('recognizes an empty layout', () => {
    expect(isBlankLayout(null)).toBe(true);
    expect(isBlankLayout(layout())).toBe(true);
    expect(isBlankLayout({ ...layout(), title: { text: 'Ana' } })).toBe(false);
  });

  it('no longer looks at the social icons that left the layout', () => {
    const withIcons = layout({
      icons: {
        background: 'rgba(255,255,255,0.1)',
        fill: '#FFFFFF',
        shape: 'SQUIRCLE',
        outline: true,
        items: [{ platform: 'INSTAGRAM', url: 'https://instagram.com/ana' }],
      },
    } as Partial<LayoutDto>);
    expect(isBlankLayout(withIcons)).toBe(true);
    expect(premiumVisualChanges({ layout: withIcons }, stored())).toEqual([]);
    expect(premiumVisualChanges({ layout: layout() }, stored({ layout: asJson(withIcons) }))).toEqual([]);
  });
});

describe('ProfilesService.update', () => {
  let prisma: { profile: Record<string, ReturnType<typeof vi.fn>> };
  let entitlements: { assert: ReturnType<typeof vi.fn> };
  let service: ProfilesService;

  beforeEach(() => {
    prisma = {
      profile: {
        findUnique: vi.fn(async () => stored()),
        update: vi.fn(async () => ({ id: 'profile-1' })),
        create: vi.fn(async () => ({ id: 'profile-1' })),
      },
    };
    entitlements = { assert: vi.fn(async () => undefined) };
    service = new ProfilesService(prisma as unknown as PrismaService, entitlements as unknown as EntitlementsService);
  });

  it('saves the background colors of a locked account without asking for a subscription', async () => {
    await service.update(USER, { displayName: 'Ana', background: background({ colors: ['#FF2D55'] }), theme: 'DARK', accentColor: '#0066FF', layout: layout() });
    expect(entitlements.assert).not.toHaveBeenCalled();
    expect(prisma.profile.update).toHaveBeenCalled();
  });

  it('asks for VISUAL_EDITING before storing a premium visual', async () => {
    entitlements.assert.mockRejectedValueOnce(new ForbiddenException('Assine um plano ativo.'));
    await expect(service.update(USER, { theme: 'LIGHT' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.profile.update).not.toHaveBeenCalled();
  });

  it('answers 404 when there is no profile yet', async () => {
    prisma.profile.findUnique.mockResolvedValueOnce(null);
    await expect(service.update(USER, { displayName: 'Ana' })).rejects.toBeInstanceOf(NotFoundException);
    expect(entitlements.assert).not.toHaveBeenCalled();
  });

  it('gates a profile created already carrying premium visuals', async () => {
    prisma.profile.findUnique.mockResolvedValueOnce(null);
    entitlements.assert.mockRejectedValueOnce(new ForbiddenException('Assine um plano ativo.'));
    await expect(
      service.create(USER, { username: 'ana', displayName: 'Ana', theme: 'LIGHT' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.profile.create).not.toHaveBeenCalled();
  });

  it('creates a plain profile without a subscription', async () => {
    prisma.profile.findUnique.mockResolvedValueOnce(null);
    await service.create(USER, { username: 'ana', displayName: 'Ana' });
    expect(entitlements.assert).not.toHaveBeenCalled();
    expect(prisma.profile.create).toHaveBeenCalled();
  });
});
