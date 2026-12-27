import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { socialIconSelect } from '../profiles/profiles.service.js';
import { MAX_ICON_URL_LENGTH, SOCIAL_ICON_URL_MESSAGE, SOCIAL_ICON_URL_PATTERN } from './social-icon-url.js';
import type { CreateSocialIconDto, ReorderSocialIconsDto, UpdateSocialIconDto } from './dto/social-icon.dto.js';

export const MAX_ICONS = 6;

export function parseSocialIconUrl(raw: unknown): string {
  const url = typeof raw === 'string' ? raw.trim() : '';
  if (url.length === 0) {
    throw new BadRequestException('url is required');
  }
  if (url.length > MAX_ICON_URL_LENGTH) {
    throw new BadRequestException(`url must be at most ${MAX_ICON_URL_LENGTH} characters`);
  }
  if (!SOCIAL_ICON_URL_PATTERN.test(url)) {
    throw new BadRequestException(SOCIAL_ICON_URL_MESSAGE);
  }
  return url;
}

@Injectable()
export class SocialIconsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string) {
    const profile = await this.requireProfile(userId);
    return this.listFor(profile.id);
  }

  async create(userId: string, dto: CreateSocialIconDto) {
    const profile = await this.requireProfile(userId);
    const url = parseSocialIconUrl(dto.url);
    await this.prisma.$transaction(async (tx) => {
      const count = await tx.socialIcon.count({ where: { profileId: profile.id } });
      if (count >= MAX_ICONS) {
        throw new BadRequestException(`You can have at most ${MAX_ICONS} social icons`);
      }
      const last = await tx.socialIcon.findFirst({
        where: { profileId: profile.id },
        orderBy: { position: 'desc' },
        select: { position: true },
      });
      await tx.socialIcon.create({
        data: { profileId: profile.id, platform: dto.platform, url, position: (last?.position ?? -1) + 1 },
      });
    });
    return this.listFor(profile.id);
  }

  async update(userId: string, iconId: string, dto: UpdateSocialIconDto) {
    const profile = await this.requireProfile(userId);
    const current = await this.prisma.socialIcon.findFirst({
      where: { id: iconId, profileId: profile.id },
      select: { id: true },
    });
    if (!current) {
      throw new NotFoundException('Social icon not found');
    }
    if (dto.platform === undefined && dto.url === undefined) {
      throw new BadRequestException('Nothing to update');
    }
    await this.prisma.socialIcon.update({
      where: { id: current.id },
      data: {
        ...(dto.platform === undefined ? {} : { platform: dto.platform }),
        ...(dto.url === undefined ? {} : { url: parseSocialIconUrl(dto.url) }),
      },
    });
    return this.listFor(profile.id);
  }

  async remove(userId: string, iconId: string) {
    const profile = await this.requireProfile(userId);
    const current = await this.prisma.socialIcon.findFirst({
      where: { id: iconId, profileId: profile.id },
      select: { id: true, position: true },
    });
    if (!current) {
      throw new NotFoundException('Social icon not found');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.socialIcon.delete({ where: { id: current.id } });
      await tx.socialIcon.updateMany({
        where: { profileId: profile.id, position: { gt: current.position } },
        data: { position: { decrement: 1 } },
      });
    });
    return this.listFor(profile.id);
  }

  async reorder(userId: string, dto: ReorderSocialIconsDto) {
    const profile = await this.requireProfile(userId);
    const unique = new Set(dto.ids);
    if (unique.size !== dto.ids.length) {
      throw new BadRequestException('Duplicated ids in reorder request');
    }
    const owned = await this.prisma.socialIcon.findMany({ where: { profileId: profile.id }, select: { id: true } });
    const ownedIds = new Set(owned.map((icon) => icon.id));
    if (owned.length !== dto.ids.length || dto.ids.some((id) => !ownedIds.has(id))) {
      throw new BadRequestException('Reorder request must include every social icon exactly once');
    }
    await this.prisma.$transaction(
      dto.ids.map((id, index) => this.prisma.socialIcon.update({ where: { id }, data: { position: index } })),
    );
    return this.listFor(profile.id);
  }

  private listFor(profileId: string) {
    return this.prisma.socialIcon.findMany({
      where: { profileId },
      select: socialIconSelect,
      orderBy: { position: 'asc' },
    });
  }

  private async requireProfile(userId: string): Promise<{ id: string }> {
    const profile = await this.prisma.profile.findUnique({ where: { userId }, select: { id: true } });
    if (!profile) {
      throw new NotFoundException('Create your profile before adding social icons');
    }
    return profile;
  }
}
