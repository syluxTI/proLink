import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { Platform } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { canonicalJson } from '../renders/render.hash.js';
import { normalizeStoredTrailer, type TrailerScript } from './trailer.schema.js';

export const TRAILER_LIBRARY_PAGE_SIZE = 24;
export const TRAILER_LIBRARY_MAX_PAGE_SIZE = 60;

export interface TrailerLibraryOrigin {
  id: string;
  platform: Platform;
  label: string | null;
  handle: string | null;
  url: string;
}

export interface TrailerLibrarySnapshot {
  source: string;
  model: string | null;
  notes: string | null;
  script: TrailerScript;
}

export interface TrailerLibraryItemDto {
  id: string;
  linkId: string | null;
  platform: Platform;
  label: string | null;
  handle: string | null;
  url: string | null;
  source: string;
  model: string | null;
  notes: string | null;
  script: TrailerScript;
  createdAt: string;
  linkExists: boolean;
  attached: boolean;
}

export interface TrailerLibraryPageDto {
  items: TrailerLibraryItemDto[];
  nextCursor: string | null;
}

type AssetRow = {
  id: string;
  linkId: string | null;
  platform: Platform;
  label: string | null;
  handle: string | null;
  url: string | null;
  source: string;
  model: string | null;
  notes: string | null;
  script: Prisma.JsonValue;
  createdAt: Date;
};

const SELECT = {
  id: true,
  linkId: true,
  platform: true,
  label: true,
  handle: true,
  url: true,
  source: true,
  model: true,
  notes: true,
  script: true,
  createdAt: true,
} as const;

@Injectable()
export class TrailerLibraryService {
  private readonly logger = new Logger(TrailerLibraryService.name);

  constructor(private readonly prisma: PrismaService) {}

  async save(userId: string, origin: TrailerLibraryOrigin, snapshot: TrailerLibrarySnapshot): Promise<string | null> {
    const canonical = canonicalJson(snapshot.script);
    const siblings = await this.prisma.trailerAsset.findMany({
      where: { userId, linkId: origin.id },
      select: { id: true, script: true },
    });
    const twin = siblings.find((row) => canonicalJson(row.script) === canonical);
    const data = {
      platform: origin.platform,
      label: origin.label,
      handle: origin.handle,
      url: origin.url,
      source: snapshot.source,
      model: snapshot.model,
      notes: snapshot.notes,
    };
    if (twin) {
      await this.prisma.trailerAsset.update({ where: { id: twin.id }, data });
      return twin.id;
    }
    const created = await this.prisma.trailerAsset.create({
      data: {
        ...data,
        userId,
        linkId: origin.id,
        script: snapshot.script as unknown as Prisma.InputJsonValue,
      },
      select: { id: true },
    });
    this.logger.log(`Trailer do link ${origin.id} guardado na galeria de ${userId} como ${created.id}`);
    return created.id;
  }

  async saveFromLink(userId: string, linkId: string): Promise<string | null> {
    const link = await this.prisma.link.findFirst({
      where: { id: linkId, profile: { userId } },
      select: {
        id: true,
        platform: true,
        label: true,
        handle: true,
        url: true,
        trailer: { select: { status: true, source: true, model: true, notes: true, script: true } },
      },
    });
    const trailer = link?.trailer;
    if (!link || !trailer || trailer.status !== 'READY' || !trailer.script) return null;
    return this.save(
      userId,
      { id: link.id, platform: link.platform, label: link.label, handle: link.handle, url: link.url },
      {
        source: trailer.source,
        model: trailer.model,
        notes: trailer.notes,
        script: trailer.script as unknown as TrailerScript,
      },
    );
  }

  async list(userId: string, params: { cursor?: string; limit?: number }): Promise<TrailerLibraryPageDto> {
    const take = Math.min(Math.max(params.limit ?? TRAILER_LIBRARY_PAGE_SIZE, 1), TRAILER_LIBRARY_MAX_PAGE_SIZE);
    const rows = (await this.prisma.trailerAsset.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
      select: SELECT,
    })) as AssetRow[];

    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    const attached = await this.attachedScripts(page);
    const items = page.map((row) => this.toItem(row, attached));
    return { items, nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null };
  }

  async remove(userId: string, id: string): Promise<{ id: string; removedAt: string }> {
    const gone = await this.prisma.trailerAsset.deleteMany({ where: { id, userId } });
    if (gone.count === 0) {
      throw new NotFoundException('Trailer não encontrado.');
    }
    return { id, removedAt: new Date().toISOString() };
  }

  async apply(userId: string, id: string): Promise<{ id: string; linkId: string }> {
    const asset = (await this.prisma.trailerAsset.findFirst({
      where: { id, userId },
      select: SELECT,
    })) as AssetRow | null;
    if (!asset) {
      throw new NotFoundException('Trailer não encontrado.');
    }
    if (!asset.linkId) {
      throw new NotFoundException('O link deste trailer não existe mais.');
    }
    const link = await this.prisma.link.findFirst({
      where: { id: asset.linkId, profile: { userId } },
      select: { id: true },
    });
    if (!link) {
      throw new NotFoundException('O link deste trailer não existe mais.');
    }
    const script = asset.script as unknown as Prisma.InputJsonValue;
    await this.prisma.linkTrailer.upsert({
      where: { linkId: link.id },
      create: {
        linkId: link.id,
        status: 'READY',
        source: asset.source,
        model: asset.model,
        notes: asset.notes,
        script,
        error: null,
      },
      update: {
        status: 'READY',
        source: asset.source,
        model: asset.model,
        notes: asset.notes,
        script,
        error: null,
      },
    });
    return { id: asset.id, linkId: link.id };
  }

  private async attachedScripts(rows: readonly AssetRow[]): Promise<Map<string, string>> {
    const ids = [...new Set(rows.map((row) => row.linkId).filter((id): id is string => id !== null))];
    if (ids.length === 0) return new Map();
    const trailers = await this.prisma.linkTrailer.findMany({
      where: { linkId: { in: ids }, status: 'READY' },
      select: { linkId: true, script: true },
    });
    const map = new Map<string, string>();
    for (const trailer of trailers) {
      if (!trailer.script) continue;
      map.set(trailer.linkId, canonicalJson(trailer.script));
    }
    return map;
  }

  private toItem(row: AssetRow, attached: Map<string, string>): TrailerLibraryItemDto {
    const script = normalizeStoredTrailer(row.script as unknown as TrailerScript);
    const live = row.linkId ? attached.get(row.linkId) : undefined;
    return {
      id: row.id,
      linkId: row.linkId,
      platform: row.platform,
      label: row.label,
      handle: row.handle,
      url: row.url,
      source: row.source,
      model: row.model,
      notes: row.notes,
      script,
      createdAt: row.createdAt.toISOString(),
      linkExists: row.linkId !== null,
      attached: live !== undefined && live === canonicalJson(row.script),
    };
  }
}
