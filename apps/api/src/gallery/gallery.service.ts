import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Readable } from 'node:stream';
import type { Prisma } from '../generated/prisma/client.js';
import type { MediaKind } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.types.js';
import type {
  GalleryDetailDto,
  GalleryItemDto,
  GalleryPageDto,
  GalleryRemovedDto,
  GallerySignedDownloadDto,
} from './dto/gallery.dto.js';
import {
  backgroundWithout,
  layoutWithout,
  scriptWithout,
  usagesOf,
  type GalleryUsage,
  type UsageSnapshot,
} from './gallery.usage.js';

export const DEFAULT_PAGE_SIZE = 24;
export const MAX_PAGE_SIZE = 60;
export const DOWNLOAD_TTL_SECONDS = 300;
const THUMBNAIL_TTL_SECONDS = 900;

type AssetRow = {
  id: string;
  kind: MediaKind;
  source: 'UPLOAD' | 'AI';
  storageKey: string;
  thumbnailKey: string | null;
  mimeType: string;
  bytes: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  originalName: string | null;
  createdAt: Date;
  generation: { id: string; status: GalleryItemDto['generationStatus']; error: string | null; prompt: string } | null;
};

export interface GalleryStreamDownload {
  mode: 'stream';
  body: Readable;
  contentType: string;
  bytes: number | null;
  fileName: string;
}

const SELECT = {
  id: true,
  kind: true,
  source: true,
  storageKey: true,
  thumbnailKey: true,
  mimeType: true,
  bytes: true,
  width: true,
  height: true,
  durationMs: true,
  originalName: true,
  createdAt: true,
  generation: { select: { id: true, status: true, error: true, prompt: true } },
} as const;

const NO_USAGE: UsageSnapshot = { avatarUrls: [], background: null, layout: null, coverUrls: [], scripts: [] };

@Injectable()
export class GalleryService {
  private readonly logger = new Logger(GalleryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async list(userId: string, params: { kind?: MediaKind; cursor?: string; limit?: number }): Promise<GalleryPageDto> {
    const take = Math.min(Math.max(params.limit ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
    const rows = (await this.prisma.mediaAsset.findMany({
      where: { userId, deletedAt: null, ...(params.kind ? { kind: params.kind } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
      select: SELECT,
    })) as AssetRow[];

    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    const usage = page.length > 0 ? await this.usageSnapshot(userId) : NO_USAGE;
    const items = await Promise.all(page.map((row) => this.toItem(row, usage)));
    return { items, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null };
  }

  async detail(userId: string, id: string): Promise<GalleryDetailDto> {
    const row = await this.findOwned(userId, id);
    return {
      ...(await this.toItem(row, await this.usageSnapshot(userId))),
      generationError: row.generation?.error ?? null,
      generationPrompt: row.generation?.prompt ?? null,
    };
  }

  async download(userId: string, id: string): Promise<GallerySignedDownloadDto | GalleryStreamDownload> {
    const row = await this.findOwned(userId, id);
    const fileName = this.fileNameFor(row);
    if (this.storage.driver === 's3') {
      return {
        mode: 'url',
        url: await this.storage.signedUrl(row.storageKey, DOWNLOAD_TTL_SECONDS, fileName),
        expiresInSeconds: DOWNLOAD_TTL_SECONDS,
        fileName,
      };
    }
    const object = await this.storage.get(row.storageKey);
    return {
      mode: 'stream',
      body: object.body,
      contentType: object.contentType ?? row.mimeType,
      bytes: object.bytes ?? row.bytes,
      fileName,
    };
  }

  async remove(userId: string, id: string): Promise<GalleryRemovedDto> {
    const row = await this.findOwned(userId, id);
    const unlinked = await this.prisma.$transaction(async (tx) => {
      const cleared = await this.unlink(tx, userId, row.storageKey);
      const gone = await tx.mediaAsset.deleteMany({ where: { id, userId } });
      if (gone.count === 0) {
        throw new NotFoundException('Arquivo não encontrado.');
      }
      return cleared;
    });
    for (const key of [row.storageKey, row.thumbnailKey]) {
      if (!key) continue;
      try {
        await this.storage.delete(key);
      } catch (error) {
        this.logger.warn(`Storage cleanup failed for asset ${id}: ${(error as Error).message}`);
      }
    }
    return { id, deletedAt: new Date().toISOString(), unlinked };
  }

  private async usageSnapshot(userId: string): Promise<UsageSnapshot> {
    const profile = await this.prisma.profile.findUnique({
      where: { userId },
      select: {
        avatarUrl: true,
        background: true,
        layout: true,
        user: { select: { avatarUrl: true } },
        links: { select: { coverUrl: true, trailer: { select: { script: true } } } },
      },
    });
    if (!profile) return NO_USAGE;
    return {
      avatarUrls: [profile.avatarUrl, profile.user?.avatarUrl],
      background: profile.background,
      layout: profile.layout,
      coverUrls: profile.links.map((link) => link.coverUrl),
      scripts: profile.links.map((link) => link.trailer?.script ?? null),
    };
  }

  private async unlink(tx: Prisma.TransactionClient, userId: string, key: string): Promise<GalleryUsage[]> {
    const cleared = new Set<GalleryUsage>();
    const account = await tx.user.updateMany({
      where: { id: userId, avatarUrl: { contains: key } },
      data: { avatarUrl: null },
    });
    if (account.count > 0) cleared.add('AVATAR');

    const profile = await tx.profile.findUnique({
      where: { userId },
      select: { id: true, avatarUrl: true, background: true, layout: true },
    });
    if (!profile) return [...cleared];

    const data: Prisma.ProfileUpdateInput = {};
    if (profile.avatarUrl?.includes(key)) {
      data.avatarUrl = null;
      cleared.add('AVATAR');
    }
    const background = backgroundWithout(profile.background, key);
    if (background) {
      data.background = background as Prisma.InputJsonValue;
      cleared.add('BACKGROUND');
    }
    const layout = layoutWithout(profile.layout, key);
    if (layout) {
      data.layout = layout.value as Prisma.InputJsonValue;
      for (const usage of layout.usages) cleared.add(usage);
    }
    if (Object.keys(data).length > 0) {
      await tx.profile.update({ where: { id: profile.id }, data });
    }

    const covers = await tx.link.updateMany({
      where: { profileId: profile.id, coverUrl: { contains: key } },
      data: { coverUrl: null, coverType: 'IMAGE', coverMuted: true },
    });
    if (covers.count > 0) cleared.add('COVER');

    const trailers = await tx.linkTrailer.findMany({
      where: { link: { profileId: profile.id } },
      select: { id: true, script: true },
    });
    for (const trailer of trailers) {
      const script = scriptWithout(trailer.script, key);
      if (!script) continue;
      await tx.linkTrailer.update({ where: { id: trailer.id }, data: { script: script as Prisma.InputJsonValue } });
      cleared.add('TRAILER');
    }

    const saved = await tx.trailerAsset.findMany({ where: { userId }, select: { id: true, script: true } });
    for (const asset of saved) {
      const script = scriptWithout(asset.script, key);
      if (!script) continue;
      await tx.trailerAsset.update({ where: { id: asset.id }, data: { script: script as Prisma.InputJsonValue } });
      cleared.add('TRAILER');
    }
    return [...cleared];
  }

  private async findOwned(userId: string, id: string): Promise<AssetRow> {
    const row = (await this.prisma.mediaAsset.findFirst({
      where: { id, userId, deletedAt: null },
      select: SELECT,
    })) as AssetRow | null;
    if (!row) {
      throw new NotFoundException('Arquivo não encontrado.');
    }
    return row;
  }

  private async toItem(row: AssetRow, usage: UsageSnapshot): Promise<GalleryItemDto> {
    const previewKey = row.thumbnailKey ?? (row.kind === 'IMAGE' ? row.storageKey : null);
    return {
      id: row.id,
      kind: row.kind,
      source: row.source,
      mimeType: row.mimeType,
      bytes: row.bytes,
      width: row.width,
      height: row.height,
      durationMs: row.durationMs,
      originalName: row.originalName,
      createdAt: row.createdAt.toISOString(),
      thumbnailUrl: previewKey ? await this.storage.signedUrl(previewKey, THUMBNAIL_TTL_SECONDS) : null,
      hasThumbnail: row.thumbnailKey !== null,
      generationId: row.generation?.id ?? null,
      generationStatus: row.generation?.status ?? null,
      usedIn: usagesOf(row.storageKey, usage),
    };
  }

  private fileNameFor(row: AssetRow): string {
    if (row.originalName) {
      const safe = row.originalName.replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 120);
      if (safe && safe !== '-') return safe;
    }
    const extension = row.storageKey.split('.').pop() ?? 'bin';
    return `${row.id}.${extension}`;
  }
}
