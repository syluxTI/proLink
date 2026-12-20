import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { normalizeUsername } from '../common/utils/username.js';
import type { BackgroundDto, CreateProfileDto, LayoutDto, UpdateProfileDto } from './dto/profile.dto.js';
import { Prisma } from '../generated/prisma/client.js';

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

@Injectable()
export class ProfilesService {
  constructor(private readonly prisma: PrismaService) {}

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
