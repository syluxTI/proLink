import { EntitlementsService } from '../billing/entitlements.service.js';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { normalizeUsername } from '../common/utils/username.js';
import type { BackgroundDto, CreateProfileDto, LayoutDto, UpdateProfileDto } from './dto/profile.dto.js';
import { Prisma } from '../generated/prisma/client.js';
import type { Theme } from '../generated/prisma/enums.js';

export const socialIconSelect = {
  id: true,
  platform: true,
  url: true,
  position: true,
} satisfies Prisma.SocialIconSelect;

export const profileSelect = {
  id: true,
  username: true,
  displayName: true,
  headline: true,
  bio: true,
  avatarUrl: true,
  theme: true,
  accentColor: true,
  tasteNotes: true,
  background: true,
  layout: true,
  isPublished: true,
  views: true,
  socialIcons: { select: socialIconSelect, orderBy: { position: 'asc' } },
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ProfileSelect;

export const linkSelect = {
  id: true,
  platform: true,
  label: true,
  handle: true,
  url: true,
  position: true,
  tileSize: true,
  coverUrl: true,
  coverType: true,
  coverMuted: true,
  autoCoverUrl: true,
  autoCoverType: true,
  preview: true,
  isActive: true,
  clicks: true,
  trailer: { select: { status: true, source: true, model: true, notes: true, script: true, error: true, updatedAt: true } },
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.LinkSelect;

export const currentVisualsSelect = {
  theme: true,
  accentColor: true,
  background: true,
  layout: true,
} satisfies Prisma.ProfileSelect;

export const DEFAULT_THEME: Theme = 'DARK';
export const DEFAULT_ACCENT_COLOR = '#0066FF';
export const DEFAULT_BACKGROUND_STYLE = 'AURORA';

export interface CurrentVisuals {
  theme: Theme;
  accentColor: string;
  background: Prisma.JsonValue | null;
  layout: Prisma.JsonValue | null;
}

export const NEW_PROFILE_VISUALS: CurrentVisuals = {
  theme: DEFAULT_THEME,
  accentColor: DEFAULT_ACCENT_COLOR,
  background: null,
  layout: null,
};

export function premiumVisualChanges(
  dto: Pick<UpdateProfileDto, 'theme' | 'accentColor' | 'background' | 'layout'>,
  current: CurrentVisuals,
): string[] {
  const changed: string[] = [];
  if (dto.theme !== undefined && dto.theme !== current.theme) changed.push('theme');
  if (dto.accentColor !== undefined && dto.accentColor.toUpperCase() !== current.accentColor.toUpperCase()) {
    changed.push('accentColor');
  }
  changed.push(...backgroundPremiumChanges(dto.background, current.background));
  if (layoutPremiumChange(dto.layout, current.layout)) changed.push('layout');
  return changed;
}

function backgroundPremiumChanges(next: BackgroundDto | null | undefined, stored: Prisma.JsonValue | null): string[] {
  if (next === undefined || next === null) return [];
  const current = storedBackground(stored);
  const normalized = normalizeBackground(next);
  const changed: string[] = [];
  if (normalized.style !== current.style && normalized.style !== 'SOLID') changed.push('background.style');
  if (normalized.imageUrl !== current.imageUrl) changed.push('background.imageUrl');
  return changed;
}

function storedBackground(stored: Prisma.JsonValue | null): { style: string; imageUrl: string | null } {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
    return { style: DEFAULT_BACKGROUND_STYLE, imageUrl: null };
  }
  const row = stored as Record<string, unknown>;
  return {
    style: typeof row['style'] === 'string' ? row['style'] : DEFAULT_BACKGROUND_STYLE,
    imageUrl: typeof row['imageUrl'] === 'string' && row['imageUrl'].length > 0 ? row['imageUrl'] : null,
  };
}

function layoutPremiumChange(next: LayoutDto | null | undefined, stored: Prisma.JsonValue | null): boolean {
  if (next === undefined || next === null) return false;
  const normalized = normalizeLayout(next);
  if (isBlankLayout(stored)) return !isBlankLayout(normalized);
  return JSON.stringify(withoutIconItems(normalized)) !== JSON.stringify(withoutIconItems(stored));
}

function withoutIconItems(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const layout = value as Record<string, unknown>;
  const icons = layout['icons'];
  if (!icons || typeof icons !== 'object' || Array.isArray(icons)) return layout;
  return { ...layout, icons: { ...(icons as Record<string, unknown>), items: [] } };
}

export function isBlankLayout(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return true;
  const layout = value as Record<string, unknown>;
  const hero = (layout['hero'] ?? {}) as Record<string, unknown>;
  const title = (layout['title'] ?? {}) as Record<string, unknown>;
  const slots = Array.isArray(layout['slots']) ? (layout['slots'] as Record<string, unknown>[]) : [];
  const heroImage = typeof hero['imageUrl'] === 'string' ? hero['imageUrl'] : '';
  const titleText = typeof title['text'] === 'string' ? title['text'] : '';
  return (
    heroImage.length === 0 &&
    titleText.length === 0 &&
    slots.every((slot) => {
      const mediaUrl = typeof slot?.['mediaUrl'] === 'string' ? slot['mediaUrl'] : '';
      return mediaUrl.length === 0 && (slot?.['platform'] ?? null) === null;
    })
  );
}

function storedSlotPlatforms(stored: unknown): Map<string, string | null> {
  const platforms = new Map<string, string | null>();
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return platforms;
  const slots = (stored as Record<string, unknown>)['slots'];
  if (!Array.isArray(slots)) return platforms;
  for (const slot of slots as Record<string, unknown>[]) {
    if (typeof slot?.['id'] !== 'string') continue;
    platforms.set(slot['id'], typeof slot['platform'] === 'string' ? slot['platform'] : null);
  }
  return platforms;
}

export function newSlotPlatforms(next: LayoutDto | null | undefined, stored: unknown): LayoutDto['slots'] {
  if (!next) return [];
  const current = storedSlotPlatforms(stored);
  return next.slots.filter((slot) => Boolean(slot.platform) && current.get(slot.id) !== slot.platform);
}

export function slotNetworkConflict(slots: LayoutDto['slots'], linkPlatforms: string[], iconPlatforms: string[]): string | null {
  for (const slot of slots) {
    const platform = slot.platform;
    if (!platform) continue;
    if (iconPlatforms.includes(platform)) return platform;
    if (slot.source !== 'AI' && linkPlatforms.includes(platform)) return platform;
  }
  return null;
}

@Injectable()
export class ProfilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlements: EntitlementsService,
  ) {}

  async getMine(userId: string) {
    const profile = await this.prisma.profile.findUnique({
      where: { userId },
      select: { ...profileSelect, links: { select: linkSelect, orderBy: { position: 'asc' } } },
    });
    if (!profile) {
      throw new NotFoundException('Profile not created yet');
    }
    return profile;
  }

  async isUsernameAvailable(raw: string, excludeUserId?: string): Promise<{ username: string; available: boolean }> {
    const username = this.parseUsername(raw);
    const existing = await this.prisma.profile.findUnique({ where: { username }, select: { userId: true } });
    return { username, available: !existing || existing.userId === excludeUserId };
  }

  async create(userId: string, dto: CreateProfileDto) {
    const username = this.parseUsername(dto.username);
    const existing = await this.prisma.profile.findUnique({ where: { userId }, select: { id: true } });
    if (existing) {
      throw new ConflictException('Profile already exists');
    }
    if (premiumVisualChanges(dto, NEW_PROFILE_VISUALS).length > 0) {
      await this.entitlements.assert(userId, 'VISUAL_EDITING');
    }
    try {
      return await this.prisma.profile.create({
        data: {
          userId,
          username,
          displayName: dto.displayName,
          headline: dto.headline ?? null,
          bio: dto.bio ?? null,
          avatarUrl: dto.avatarUrl ?? null,
          theme: dto.theme ?? 'DARK',
          tasteNotes: dto.tasteNotes ?? null,
          background: dto.background ? (normalizeBackground(dto.background) as Prisma.InputJsonValue) : undefined,
          layout: dto.layout ? (normalizeLayout(dto.layout) as Prisma.InputJsonValue) : undefined,
          accentColor: dto.accentColor ?? '#0066FF',
          isPublished: dto.isPublished ?? true,
        },
        select: { ...profileSelect, links: { select: linkSelect, orderBy: { position: 'asc' } } },
      });
    } catch (error) {
      this.rethrowUnique(error);
    }
  }

  async update(userId: string, dto: UpdateProfileDto) {
    const current = await this.prisma.profile.findUnique({ where: { userId }, select: currentVisualsSelect });
    if (!current) {
      throw new NotFoundException('Profile not created yet');
    }
    if (premiumVisualChanges(dto, current).length > 0) {
      await this.entitlements.assert(userId, 'VISUAL_EDITING');
    }
    const changedSlots = newSlotPlatforms(dto.layout, current.layout);
    if (changedSlots.length > 0) {
      const [links, icons] = await Promise.all([
        this.prisma.link.findMany({ where: { profile: { userId } }, select: { platform: true } }),
        this.prisma.socialIcon.findMany({ where: { profile: { userId } }, select: { platform: true } }),
      ]);
      const conflict = slotNetworkConflict(
        changedSlots,
        links.map((link) => link.platform),
        icons.map((icon) => icon.platform),
      );
      if (conflict) throw new BadRequestException(`${conflict} is already on your page`);
    }
    const data: Prisma.ProfileUpdateInput = {};
    if (dto.username !== undefined) data.username = this.parseUsername(dto.username);
    if (dto.displayName !== undefined) data.displayName = dto.displayName;
    if (dto.headline !== undefined) data.headline = dto.headline;
    if (dto.bio !== undefined) data.bio = dto.bio;
    if (dto.avatarUrl !== undefined) data.avatarUrl = dto.avatarUrl;
    if (dto.theme !== undefined) data.theme = dto.theme;
    if (dto.accentColor !== undefined) data.accentColor = dto.accentColor.toUpperCase();
    if (dto.isPublished !== undefined) data.isPublished = dto.isPublished;
    if (dto.tasteNotes !== undefined) data.tasteNotes = dto.tasteNotes;
    if (dto.background !== undefined) data.background = dto.background ? (normalizeBackground(dto.background) as Prisma.InputJsonValue) : Prisma.DbNull;
    if (dto.layout !== undefined) data.layout = dto.layout ? (normalizeLayout(dto.layout) as Prisma.InputJsonValue) : Prisma.DbNull;

    try {
      return await this.prisma.profile.update({
        where: { userId },
        data,
        select: { ...profileSelect, links: { select: linkSelect, orderBy: { position: 'asc' } } },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('Profile not created yet');
      }
      this.rethrowUnique(error);
    }
  }

  private parseUsername(raw: string): string {
    try {
      return normalizeUsername(raw);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
  }

  private rethrowUnique(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictException('Username is already taken');
    }
    throw error;
  }
}

function normalizeLayout(input: LayoutDto) {
  return {
    hero: {
      imageUrl: input.hero.imageUrl ?? null,
      scale: Math.round(input.hero.scale * 100) / 100,
      offsetX: Math.round(input.hero.offsetX),
      offsetY: Math.round(input.hero.offsetY),
      shadow: Math.round(input.hero.shadow * 100) / 100,
    },
    title: {
      text: input.title.text,
      preset: input.title.preset,
      color: input.title.color.toUpperCase(),
      accent: input.title.accent.toUpperCase(),
    },
    icons: {
      background: input.icons.background,
      fill: input.icons.fill.toUpperCase(),
      shape: input.icons.shape,
      outline: input.icons.outline,
      items: (input.icons.items ?? []).map((item) => ({ platform: item.platform, url: item.url ?? '' })),
    },
    slots: input.slots.map((slot) => ({
      id: slot.id,
      platform: slot.platform ?? null,
      source: slot.source,
      mediaUrl: slot.mediaUrl ?? null,
      url: slot.url ?? null,
    })),
  };
}

function normalizeBackground(input: BackgroundDto) {
  return {
    style: input.style,
    colors: input.colors.map((c) => c.toUpperCase()),
    imageUrl: input.style === 'IMAGE' ? (input.imageUrl ?? null) : null,
    overlay: Math.round(input.overlay * 100) / 100,
    angle: input.angle ?? 160,
  };
}
