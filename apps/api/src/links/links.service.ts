import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Platform } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { linkSelect } from '../profiles/profiles.service.js';
import { LinkCheckService } from './link-check.service.js';
import { inspectLink } from './link-safety.js';
import { SafeBrowsingService } from './safe-browsing.service.js';
import { acceptsHandle, isAdultPlatform, isVerifiable, resolveLink } from './platforms.js';
import type { CreateLinkDto, LayoutDto, ReorderLinksDto, TrailerRequestDto, UpdateLinkDto } from './dto/link.dto.js';
import { PreviewService, type LinkPreview } from '../trailers/preview.service.js';
import { TrailerService } from '../trailers/trailer.service.js';
import { TrailerLibraryService } from '../trailers/trailer-library.service.js';
import { Prisma as PrismaNs, type Prisma } from '../generated/prisma/client.js';
import { BillingService } from '../billing/billing.service.js';
import { EntitlementsService } from '../billing/entitlements.service.js';
import { SocialCoverService } from '../social/social-cover.service.js';
import { SocialProfileService } from '../social/social-profile.service.js';

const MAX_LINKS = 50;

const DEFAULT_TILE_SIZE = 'S';

interface LinkVisuals {
  tileSize: string;
  coverUrl: string | null;
  coverType: string | null;
  coverMuted: boolean;
}

export function premiumLinkVisualChanges(
  dto: Pick<UpdateLinkDto, 'tileSize' | 'coverUrl' | 'coverType' | 'coverMuted'>,
  current: LinkVisuals,
): string[] {
  const changed: string[] = [];
  if (dto.tileSize !== undefined && dto.tileSize !== current.tileSize) changed.push('tileSize');
  const nextCover = dto.coverUrl === undefined ? current.coverUrl : (dto.coverUrl || null);
  if (nextCover !== current.coverUrl && nextCover !== null) changed.push('coverUrl');
  if (dto.coverType !== undefined && dto.coverType !== current.coverType && nextCover !== null) changed.push('coverType');
  if (dto.coverMuted !== undefined && dto.coverMuted !== current.coverMuted && nextCover !== null) changed.push('coverMuted');
  return changed;
}

@Injectable()
export class LinksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly previews: PreviewService,
    private readonly trailers: TrailerService,
    private readonly trailerLibrary: TrailerLibraryService,
    private readonly checks: LinkCheckService,
    private readonly safeBrowsing: SafeBrowsingService,
    private readonly billing: BillingService,
    private readonly entitlements: EntitlementsService,
    private readonly covers: SocialCoverService,
    private readonly social: SocialProfileService,
  ) {}

  get claudeEnabled(): boolean {
    return this.trailers.claudeEnabled;
  }

  async list(userId: string) {
    const profile = await this.requireProfile(userId);
    return this.prisma.link.findMany({ where: { profileId: profile.id }, select: linkSelect, orderBy: { position: 'asc' } });
  }

  async create(userId: string, dto: CreateLinkDto) {
    const profile = await this.requireProfile(userId);
    await this.billing.assertCanAddLink(userId, await this.prisma.link.count({ where: { profileId: profile.id } }));
    const blank: LinkVisuals = { tileSize: DEFAULT_TILE_SIZE, coverUrl: null, coverType: null, coverMuted: true };
    if (premiumLinkVisualChanges(dto, blank).length > 0) {
      await this.entitlements.assert(userId, 'VISUAL_EDITING');
    }
    const resolved = this.resolve(dto.platform, dto);
    await this.assertAdultAllowed(userId, dto.platform);
    await this.assertSafeUrl(resolved.url);
    await this.assertProfileExists(dto, resolved);
    const preview = await this.previews.fetchPreview(resolved.url);
    const link = await this.prisma.$transaction(async (tx) => {
      const count = await tx.link.count({ where: { profileId: profile.id } });
      if (count >= MAX_LINKS) {
        throw new BadRequestException(`You can have at most ${MAX_LINKS} links`);
      }
      const last = await tx.link.findFirst({ where: { profileId: profile.id }, orderBy: { position: 'desc' }, select: { position: true } });
      const created = await tx.link.create({
        data: {
          profileId: profile.id,
          platform: dto.platform,
          label: dto.label || null,
          handle: resolved.handle,
          url: resolved.url,
          position: (last?.position ?? -1) + 1,
          tileSize: dto.tileSize ?? 'S',
          coverUrl: dto.coverUrl ?? null,
          coverType: dto.coverType ?? (dto.coverUrl && /\.(mp4|webm)$/i.test(dto.coverUrl) ? 'VIDEO' : 'IMAGE'),
          coverMuted: dto.coverMuted ?? true,
          preview: preview ? (preview as unknown as Prisma.InputJsonValue) : undefined,
          previewFetchedAt: preview ? new Date() : null,
          isActive: dto.isActive ?? true,
        },
        select: linkSelect,
      });
      return created;
    });
    this.covers.queue({ ...link, autoCoverAt: null });
    return link;
  }

  async update(userId: string, linkId: string, dto: UpdateLinkDto) {
    const profile = await this.requireProfile(userId);
    const current = await this.prisma.link.findFirst({ where: { id: linkId, profileId: profile.id } });
    if (!current) {
      throw new NotFoundException('Link not found');
    }
    if (premiumLinkVisualChanges(dto, current).length > 0) {
      await this.entitlements.assert(userId, 'VISUAL_EDITING');
    }
    const platform = dto.platform ?? current.platform;
    const needsResolve = dto.platform !== undefined || dto.url !== undefined || dto.handle !== undefined;
    const resolved = needsResolve
      ? this.resolve(platform, {
          url: dto.url ?? (dto.handle !== undefined || dto.platform !== undefined ? undefined : current.url),
          handle: dto.handle === null ? undefined : (dto.handle ?? current.handle ?? undefined),
        })
      : { url: current.url, handle: current.handle };

    if (needsResolve) {
      await this.assertAdultAllowed(userId, platform);
      await this.assertSafeUrl(resolved.url);
      if (dto.url === undefined && dto.handle) {
        await this.assertProfileExists({ platform, handle: dto.handle }, resolved);
      }
    }

    const updated = await this.prisma.link.update({
      where: { id: current.id },
      data: {
        platform,
        label: dto.label === undefined ? current.label : dto.label || null,
        handle: resolved.handle,
        url: resolved.url,
        isActive: dto.isActive ?? current.isActive,
        tileSize: dto.tileSize ?? current.tileSize,
        coverUrl: dto.coverUrl === undefined ? current.coverUrl : dto.coverUrl,
        coverType: dto.coverType ?? (dto.coverUrl ? (/\.(mp4|webm)$/i.test(dto.coverUrl) ? 'VIDEO' : 'IMAGE') : current.coverType),
        coverMuted: dto.coverMuted ?? current.coverMuted,
        ...(resolved.url !== current.url ? await this.previewPatch(resolved.url) : {}),
      },
      select: linkSelect,
    });
    const forget = resolved.url !== current.url || current.platform !== platform;
    this.covers.queue({ ...updated, autoCoverAt: forget ? null : current.autoCoverAt });
    return updated;
  }

  private async previewPatch(url: string): Promise<Prisma.LinkUpdateInput> {
    const preview = await this.previews.fetchPreview(url);
    return { preview: preview ? (preview as unknown as Prisma.InputJsonValue) : PrismaNs.DbNull, previewFetchedAt: preview ? new Date() : null };
  }

  async refreshPreview(userId: string, linkId: string) {
    const profile = await this.requireProfile(userId);
    const link = await this.prisma.link.findFirst({ where: { id: linkId, profileId: profile.id }, select: { id: true, url: true } });
    if (!link) throw new NotFoundException('Link not found');
    return this.prisma.link.update({ where: { id: link.id }, data: await this.previewPatch(link.url), select: linkSelect });
  }

  async updateLayout(userId: string, dto: LayoutDto) {
    const profile = await this.requireProfile(userId);
    const ids = dto.items.map((i) => i.id);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Duplicated ids in layout');
    const owned = await this.prisma.link.findMany({ where: { profileId: profile.id }, select: { id: true } });
    const ownedIds = new Set(owned.map((l) => l.id));
    if (owned.length !== ids.length || ids.some((id) => !ownedIds.has(id))) {
      throw new BadRequestException('Layout must include every link exactly once');
    }
    await this.prisma.$transaction(
      dto.items.map((item, index) => this.prisma.link.update({ where: { id: item.id }, data: { position: index, tileSize: item.tileSize } })),
    );
    return this.list(userId);
  }

  async generateTrailer(userId: string, linkId: string, dto: TrailerRequestDto) {
    await this.billing.assertActive(userId, 'gerar trailers com IA');
    const profile = await this.prisma.profile.findUnique({
      where: { userId },
      select: { id: true, displayName: true, headline: true, bio: true, accentColor: true, tasteNotes: true, avatarUrl: true },
    });
    if (!profile) throw new NotFoundException('Create your profile before adding links');
    const link = await this.prisma.link.findFirst({ where: { id: linkId, profileId: profile.id } });
    if (!link) throw new NotFoundException('Link not found');
    const [pageText, social] = await Promise.all([
      link.url.startsWith('http') ? this.previews.fetchPageText(link.url) : Promise.resolve(null),
      link.url.startsWith('http')
        ? this.social.fetch(link.platform, link.url, link.handle).catch(() => null)
        : Promise.resolve(null),
    ]);
    let preview = (link.preview as unknown as LinkPreview | null) ?? null;
    if (!preview && link.url.startsWith('http')) {
      preview = await this.previews.fetchPreview(link.url);
      if (preview) {
        await this.prisma.link.update({ where: { id: link.id }, data: { preview: preview as unknown as Prisma.InputJsonValue, previewFetchedAt: new Date() } });
      }
    }
    await this.prisma.linkTrailer.upsert({
      where: { linkId: link.id },
      create: { linkId: link.id, status: 'PENDING', notes: dto.notes ?? null },
      update: { status: 'PENDING', notes: dto.notes ?? null, error: null },
    });
    try {
      const result = await this.trailers.generate({
        displayName: profile.displayName,
        headline: profile.headline,
        bio: profile.bio,
        accentColor: profile.accentColor,
        tasteNotes: profile.tasteNotes,
        platform: link.platform,
        label: link.label,
        handle: link.handle,
        url: link.url,
        preview,
        pageText,
        notes: dto.notes ?? null,
        mode: dto.mode ?? 'standard',
        social,
        avatarUrl: profile.avatarUrl ?? null,
        coverUrl: link.coverUrl ?? null,
        autoCoverUrl: link.autoCoverUrl ?? null,
      });
      await this.prisma.linkTrailer.update({
        where: { linkId: link.id },
        data: { status: 'READY', source: result.source, model: result.model, script: result.script as unknown as Prisma.InputJsonValue, error: null },
      });
      await this.trailerLibrary
        .save(
          userId,
          { id: link.id, platform: link.platform, label: link.label, handle: link.handle, url: link.url },
          { source: result.source, model: result.model, notes: dto.notes ?? null, script: result.script },
        )
        .catch(() => null);
    } catch (error) {
      await this.prisma.linkTrailer.update({ where: { linkId: link.id }, data: { status: 'FAILED', error: (error as Error).message.slice(0, 300) } });
      throw new BadRequestException('Não foi possível gerar o trailer agora.');
    }
    return this.prisma.link.findUniqueOrThrow({ where: { id: link.id }, select: linkSelect });
  }

  async removeTrailer(userId: string, linkId: string) {
    const profile = await this.requireProfile(userId);
    const link = await this.prisma.link.findFirst({ where: { id: linkId, profileId: profile.id }, select: { id: true } });
    if (!link) throw new NotFoundException('Link not found');
    await this.trailerLibrary.saveFromLink(userId, link.id).catch(() => null);
    await this.prisma.linkTrailer.deleteMany({ where: { linkId: link.id } });
    return this.prisma.link.findUniqueOrThrow({ where: { id: link.id }, select: linkSelect });
  }

  async remove(userId: string, linkId: string): Promise<void> {
    const profile = await this.requireProfile(userId);
    const result = await this.prisma.link.deleteMany({ where: { id: linkId, profileId: profile.id } });
    if (result.count === 0) {
      throw new NotFoundException('Link not found');
    }
  }

  async reorder(userId: string, dto: ReorderLinksDto) {
    const profile = await this.requireProfile(userId);
    const unique = new Set(dto.ids);
    if (unique.size !== dto.ids.length) {
      throw new BadRequestException('Duplicated ids in reorder request');
    }
    const owned = await this.prisma.link.findMany({ where: { profileId: profile.id }, select: { id: true } });
    const ownedIds = new Set(owned.map((l) => l.id));
    if (owned.length !== dto.ids.length || dto.ids.some((id) => !ownedIds.has(id))) {
      throw new BadRequestException('Reorder request must include every link exactly once');
    }
    await this.prisma.$transaction(
      dto.ids.map((id, index) => this.prisma.link.update({ where: { id }, data: { position: index } })),
    );
    return this.list(userId);
  }

  private resolve(platform: CreateLinkDto['platform'], input: { url?: string; handle?: string }) {
    try {
      return resolveLink(platform, input);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
  }

  private async assertAdultAllowed(userId: string, platform: Platform): Promise<void> {
    if (!isAdultPlatform(platform)) return;
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { adult: true } });
    if (user?.adult) return;
    throw new ForbiddenException('Confirme que você tem 18 anos ou mais para adicionar esta rede.');
  }

  private async assertSafeUrl(url: string): Promise<void> {
    const verdict = inspectLink(url);
    if (!verdict.safe) {
      throw new BadRequestException('Este endereço foi bloqueado por parecer um link suspeito.');
    }
    if (await this.safeBrowsing.flagged(url)) {
      throw new BadRequestException('Este endereço está na lista de navegação segura do Google como link perigoso.');
    }
  }

  private async assertProfileExists(dto: { platform: Platform; url?: string; handle?: string }, resolved: { url: string; handle: string | null }): Promise<void> {
    if (dto.url?.trim()) return;
    if (!dto.handle?.trim() || !acceptsHandle(dto.platform) || !isVerifiable(dto.platform)) return;
    const result = await this.checks
      .check({ platform: dto.platform, handle: dto.handle, url: undefined })
      .catch(() => null);
    if (result?.status !== 'NOT_FOUND') return;
    throw new BadRequestException(`Não encontramos esse perfil em ${resolved.url}. Confira o nome de usuário ou cole o link completo.`);
  }

  private async requireProfile(userId: string): Promise<{ id: string }> {
    const profile = await this.prisma.profile.findUnique({ where: { userId }, select: { id: true } });
    if (!profile) {
      throw new NotFoundException('Create your profile before adding links');
    }
    return profile;
  }
}
