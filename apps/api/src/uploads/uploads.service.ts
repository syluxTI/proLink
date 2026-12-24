import { BadRequestException, Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import sharp, { type Metadata } from 'sharp';
import { extractVideoPoster, probeVideo } from './media-probe.js';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.types.js';
import {
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  assertAllowedUpload,
  buildMediaKey,
  sha256,
  thumbnailKeyFor,
} from '../storage/storage.keys.js';

export type UploadKind = 'avatar' | 'background' | 'cover';

export interface StoredMedia {
  url: string;
  type: 'IMAGE' | 'VIDEO';
  width: number | null;
  height: number | null;
  bytes: number;
  durationSeconds: number | null;
  assetId: string | null;
}

export interface UploadContext {
  userId: string;
  mimeType?: string;
  originalName?: string | null;
}

export const MAX_VIDEO_SECONDS = 10;
export { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES };

const THUMBNAIL_WIDTH = 320;

const LIMITS: Record<UploadKind, { width: number; height?: number; quality: number }> = {
  avatar: { width: 512, height: 512, quality: 86 },
  background: { width: 1920, quality: 80 },
  cover: { width: 1200, quality: 82 },
};

const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'avif', 'heif', 'tiff']);

@Injectable()
export class UploadsService implements OnModuleInit {
  private readonly logger = new Logger(UploadsService.name);

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly storage: StorageService,
    private readonly prisma: PrismaService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.logger.log(`Uploads stored with the "${this.storage.driver}" storage driver`);
  }

  get publicPrefix(): string {
    return `/${this.env.apiPrefix}/uploads`;
  }

  async storeVideo(buffer: Buffer, context: UploadContext): Promise<StoredMedia> {
    if (buffer.length > MAX_VIDEO_BYTES) {
      throw new BadRequestException('O vídeo deve ter no máximo 50 MB.');
    }
    const probe = await probeVideo(buffer);
    if (!probe) {
      throw new BadRequestException('Envie um vídeo MP4 ou WebM.');
    }
    if (probe.durationSeconds === null) {
      throw new BadRequestException('Não foi possível ler a duração do vídeo.');
    }
    if (probe.durationSeconds > MAX_VIDEO_SECONDS + 0.5) {
      throw new BadRequestException(`O vídeo deve ter no máximo ${MAX_VIDEO_SECONDS} segundos.`);
    }
    const mimeType = probe.container === 'mp4' ? 'video/mp4' : 'video/webm';
    assertAllowedUpload(mimeType, buffer.length);

    const key = buildMediaKey(context.userId, 'VIDEO', probe.container);
    await this.storage.put(key, buffer, { contentType: mimeType, checksum: sha256(buffer) });

    const thumbnailKey = await this.storeVideoThumbnail(key, buffer, probe.container);
    const durationSeconds = Math.round(probe.durationSeconds * 10) / 10;
    const assetId = await this.registerAsset({
      userId: context.userId,
      kind: 'VIDEO',
      storageKey: key,
      thumbnailKey,
      mimeType,
      bytes: buffer.length,
      checksum: sha256(buffer),
      width: null,
      height: null,
      durationMs: Math.round(probe.durationSeconds * 1000),
      originalName: context.originalName ?? null,
    });

    return {
      url: this.storage.publicUrl(key),
      type: 'VIDEO',
      width: null,
      height: null,
      bytes: buffer.length,
      durationSeconds,
      assetId,
    };
  }

  async store(kind: UploadKind, buffer: Buffer, context: UploadContext): Promise<StoredMedia> {
    if (buffer.length > MAX_IMAGE_BYTES) {
      throw new BadRequestException('A imagem deve ter no máximo 5 MB.');
    }
    let metadata: Metadata;
    try {
      metadata = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata();
    } catch {
      throw new BadRequestException('O arquivo não é uma imagem válida.');
    }
    if (!metadata.format || !ALLOWED_FORMATS.has(metadata.format)) {
      throw new BadRequestException('Formato não suportado. Use JPG, PNG, WebP, GIF ou AVIF.');
    }
    const limit = LIMITS[kind];
    let pipeline = sharp(buffer, { animated: false, limitInputPixels: 40_000_000 }).rotate();
    pipeline = limit.height
      ? pipeline.resize(limit.width, limit.height, { fit: 'cover', position: 'attention', withoutEnlargement: true })
      : pipeline.resize(limit.width, undefined, { fit: 'inside', withoutEnlargement: true });
    const output = await pipeline.webp({ quality: limit.quality, effort: 4 }).toBuffer({ resolveWithObject: true });

    assertAllowedUpload('image/webp', output.info.size);
    const key = buildMediaKey(context.userId, 'IMAGE', 'webp');
    const checksum = sha256(output.data);
    await this.storage.put(key, output.data, { contentType: 'image/webp', checksum });

    const thumbnailKey = await this.storeImageThumbnail(key, output.data);
    const assetId = await this.registerAsset({
      userId: context.userId,
      kind: 'IMAGE',
      storageKey: key,
      thumbnailKey,
      mimeType: 'image/webp',
      bytes: output.info.size,
      checksum,
      width: output.info.width,
      height: output.info.height,
      durationMs: null,
      originalName: context.originalName ?? null,
    });

    return {
      url: this.storage.publicUrl(key),
      type: 'IMAGE',
      width: output.info.width,
      height: output.info.height,
      bytes: output.info.size,
      durationSeconds: null,
      assetId,
    };
  }

  async remove(url: string): Promise<void> {
    const key = this.storageKeyFromUrl(url);
    if (!key) return;
    await this.storage.delete(key).catch(() => undefined);
  }

  storageKeyFromUrl(url: string | null | undefined): string | null {
    if (!url) return null;
    const prefixed = url.match(
      /(users\/[0-9a-f-]{36}\/(?:image|video)\/[0-9a-f-]{36}(?:-thumb)?\.[a-z0-9]{2,5})(?:[?#].*)?$/i,
    );
    if (prefixed?.[1]) return prefixed[1];
    return this.fileNameFromUrl(url);
  }

  fileNameFromUrl(url: string | null | undefined): string | null {
    if (!url) return null;
    const match = url.match(/\/uploads\/((?:avatar|background|cover)-[0-9a-f-]{36}\.(?:webp|mp4|webm))(?:[?#].*)?$/);
    return match?.[1] ?? null;
  }

  private async storeImageThumbnail(key: string, data: Buffer): Promise<string | null> {
    try {
      const thumbnail = await sharp(data, { animated: false, limitInputPixels: 40_000_000 })
        .resize(THUMBNAIL_WIDTH, THUMBNAIL_WIDTH, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 72, effort: 4 })
        .toBuffer();
      const thumbnailKey = thumbnailKeyFor(key);
      await this.storage.put(thumbnailKey, thumbnail, { contentType: 'image/webp', checksum: sha256(thumbnail) });
      return thumbnailKey;
    } catch (error) {
      this.logger.warn(`Image thumbnail failed for ${key}: ${(error as Error).message}`);
      return null;
    }
  }

  private async storeVideoThumbnail(key: string, buffer: Buffer, container: 'mp4' | 'webm'): Promise<string | null> {
    const poster = await extractVideoPoster(buffer, container);
    if (!poster) {
      this.logger.warn(`ffmpeg unavailable or poster extraction failed for ${key}; thumbnailKey stays null`);
      return null;
    }
    return this.storeImageThumbnail(key, poster);
  }

  private async registerAsset(input: {
    userId: string;
    kind: 'IMAGE' | 'VIDEO';
    storageKey: string;
    thumbnailKey: string | null;
    mimeType: string;
    bytes: number;
    checksum: string;
    width: number | null;
    height: number | null;
    durationMs: number | null;
    originalName: string | null;
  }): Promise<string | null> {
    try {
      const asset = await this.prisma.mediaAsset.create({
        data: { ...input, source: 'UPLOAD' },
        select: { id: true },
      });
      return asset.id;
    } catch (error) {
      this.logger.error(`MediaAsset registration failed for ${input.storageKey}: ${(error as Error).message}`);
      return null;
    }
  }
}
