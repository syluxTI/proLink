import { randomUUID } from 'node:crypto';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { SocialCoverService } from '../social/social-cover.service.js';
import { socialIconSelect } from '../profiles/profiles.service.js';
import { USERNAME_PATTERN } from '../common/utils/username.js';
import { normalizeGclid } from './gclid.js';

export interface VisitRegistration {
  reference: string | null;
}

@Injectable()
export class PublicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly covers: SocialCoverService,
  ) {}

  async getPage(rawUsername: string) {
    const username = rawUsername.trim().toLowerCase();
    if (!USERNAME_PATTERN.test(username)) {
      throw new NotFoundException('Page not found');
    }
    const profile = await this.prisma.profile.findUnique({
      where: { username },
      select: {
        id: true,
        username: true,
        displayName: true,
        headline: true,
        bio: true,
        avatarUrl: true,
        theme: true,
        accentColor: true,
        background: true,
        layout: true,
        isPublished: true,
        user: { select: { suspendedAt: true } },
        socialIcons: { select: socialIconSelect, orderBy: { position: 'asc' } },
        links: {
          where: { isActive: true },
          orderBy: { position: 'asc' },
          select: {
            id: true,
            platform: true,
            label: true,
            handle: true,
            url: true,
            tileSize: true,
            coverUrl: true,
            coverType: true,
            coverMuted: true,
            autoCoverUrl: true,
            autoCoverType: true,
            autoCoverAt: true,
            preview: true,
            trailer: { select: { status: true, script: true } },
          },
        },
      },
    });
    if (!profile || !profile.isPublished || profile.user.suspendedAt) {
      throw new NotFoundException('Page not found');
    }
    void this.prisma.profile.update({ where: { id: profile.id }, data: { views: { increment: 1 } } }).catch(() => undefined);
    const { isPublished: _published, id: _id, user: _user, links, ...page } = profile;
    this.covers.queueMany(links);
    return {
      ...page,
      links: links.map(({ trailer, autoCoverAt: _at, ...link }) => ({ ...link, trailer: trailer?.status === 'READY' ? trailer.script : null })),
    };
  }

  async registerVisit(rawUsername: string, rawGclid: unknown): Promise<VisitRegistration> {
    const gclid = normalizeGclid(rawGclid);
    if (!gclid) return { reference: null };
    const username = rawUsername.trim().toLowerCase();
    if (!USERNAME_PATTERN.test(username)) {
      throw new NotFoundException('Page not found');
    }
    const profile = await this.prisma.profile.findFirst({
      where: { username, isPublished: true, user: { suspendedAt: null } },
      select: { id: true },
    });
    if (!profile) {
      throw new NotFoundException('Page not found');
    }
    const reference = `av_${randomUUID()}`;
    await this.prisma.adVisit.create({ data: { profileId: profile.id, username, gclid, reference } });
    return { reference };
  }

  async registerClick(rawUsername: string, linkId: string, meta: { referrer?: string; userAgent?: string }): Promise<void> {
    const username = rawUsername.trim().toLowerCase();
    const link = await this.prisma.link.findFirst({
      where: { id: linkId, isActive: true, profile: { username, isPublished: true, user: { suspendedAt: null } } },
      select: { id: true },
    });
    if (!link) {
      throw new NotFoundException('Link not found');
    }
    await this.prisma.$transaction([
      this.prisma.link.update({ where: { id: link.id }, data: { clicks: { increment: 1 } } }),
      this.prisma.linkClick.create({
        data: { linkId: link.id, referrer: meta.referrer?.slice(0, 512) ?? null, userAgent: meta.userAgent?.slice(0, 255) ?? null },
      }),
    ]);
  }
}
