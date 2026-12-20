import { BadRequestException, Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp, { type Metadata } from 'sharp';
import { probeVideo } from './media-probe.js';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';

export type UploadKind = 'avatar' | 'background' | 'cover';

export interface StoredMedia {
  url: string;
  type: 'IMAGE' | 'VIDEO';
  width: number | null;
  height: number | null;
  bytes: number;
  durationSeconds: number | null;
}

export const MAX_VIDEO_SECONDS = 10;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

const LIMITS: Record<UploadKind, { width: number; height?: number; quality: number }> = {
  avatar: { width: 512, height: 512, quality: 86 },
  background: { width: 1920, quality: 80 },
  cover: { width: 1200, quality: 82 },
};

const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'avif', 'heif', 'tiff']);

@Injectable()
export class UploadsService implements OnModuleInit {
  private readonly logger = new Logger(UploadsService.name);
  readonly directory: string;

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {
    this.directory = resolve(env.uploadsDir);
  }

  async onModuleInit(): Promise<void> {
    await mkdir(this.directory, { recursive: true });
    this.logger.log(`Uploads stored in ${this.directory}`);
  }

  get publicPrefix(): string {
    return `/${this.env.apiPrefix}/uploads`;
  }

  async storeVideo(buffer: Buffer): Promise<StoredMedia> {
    if (buffer.length > MAX_VIDEO_BYTES) {
      throw new BadRequestException('O vídeo deve ter no máximo 25 MB.');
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
    const name = `cover-${randomUUID()}.${probe.container}`;
    await writeFile(join(this.directory, name), buffer, { flag: 'wx' });
    return { url: `${this.publicPrefix}/${name}`, type: 'VIDEO', width: null, height: null, bytes: buffer.length, durationSeconds: Math.round(probe.durationSeconds * 10) / 10 };
  }

  async store(kind: UploadKind, buffer: Buffer): Promise<StoredMedia> {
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
    const name = `${kind}-${randomUUID()}.webp`;
    await writeFile(join(this.directory, name), output.data, { flag: 'wx' });
    return { url: `${this.publicPrefix}/${name}`, type: 'IMAGE', width: output.info.width, height: output.info.height, bytes: output.info.size, durationSeconds: null };
  }

  async remove(url: string): Promise<void> {
    const name = this.fileNameFromUrl(url);
    if (!name) return;
    await unlink(join(this.directory, name)).catch(() => undefined);
  }

  fileNameFromUrl(url: string | null | undefined): string | null {
    if (!url) return null;
    const match = url.match(/\/uploads\/((?:avatar|background|cover)-[0-9a-f-]{36}\.(?:webp|mp4|webm))$/);
    return match?.[1] ?? null;
  }
}
