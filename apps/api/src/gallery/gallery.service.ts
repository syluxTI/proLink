import { Injectable, NotFoundException } from '@nestjs/common';
import type { Readable } from 'node:stream';
import type { MediaKind } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.types.js';
import type {
  GalleryDetailDto,
  GalleryItemDto,
  GalleryPageDto,
  GallerySignedDownloadDto,
} from './dto/gallery.dto.js';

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

@Injectable()
export class GalleryService {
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
    const items = await Promise.all(page.map((row) => this.toItem(row)));
    return { items, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null };
  }

  async detail(userId: string, id: string): Promise<GalleryDetailDto> {
    const row = await this.findOwned(userId, id);
    return {
      ...(await this.toItem(row)),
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
        url: await this.storage.signedUrl(row.storageKey, DOWNLOAD_TTL_SECONDS),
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

  async softDelete(userId: string, id: string): Promise<{ id: string; deletedAt: string }> {
    const deletedAt = new Date();
    const result = await this.prisma.mediaAsset.updateMany({
      where: { id, userId, deletedAt: null },
      data: { deletedAt },
    });
    if (result.count === 0) {
      throw new NotFoundException('Arquivo não encontrado.');
    }
    return { id, deletedAt: deletedAt.toISOString() };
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

  private async toItem(row: AssetRow): Promise<GalleryItemDto> {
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
