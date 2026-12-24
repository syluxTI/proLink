import { HttpException, HttpStatus, Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.types.js';
import { MetaService } from '../meta/meta.service.js';
import { MetaNotConfiguredException } from '../meta/meta.errors.js';
import { TrailerScriptSchema } from '../trailers/trailer.schema.js';
import { PUBLISH_CONFIG, type PublishConfig, type PublishReadiness } from './publish.config.js';
import { permanent, type PublishPlatform } from './publish.errors.js';
import { YouTubeClient } from './youtube.client.js';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1']);
const YOUTUBE_VARIANT = 'youtube.mp4';
const META_VARIANT = 'meta.mp4';

export interface PublishResult {
  renderId: string;
  platform: PublishPlatform;
  videoId: string;
  reused: boolean;
  url?: string;
  ready?: boolean;
}

export interface PublishStatusReport {
  youtube: PublishReadiness;
  meta: ReturnType<MetaService['status']>;
}

interface RenderRow {
  id: string;
  status: string;
  format: string;
  filePath: string | null;
  youtubeVideoId: string | null;
  metaVideoId: string | null;
  linkId: string;
  link: {
    label: string | null;
    url: string;
    platform: string;
    trailer: { script: unknown } | null;
  };
}

interface VariantRef {
  relative: string;
  url: string;
  absolute?: string;
  bytes?: number;
}

interface LocalCopy {
  path: string;
  bytes: number;
  release: () => Promise<void>;
}

interface CreativeCopy {
  title: string;
  description: string;
  tags: string[];
}

function sleep(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}

@Injectable()
export class PublishService implements OnModuleInit {
  private readonly logger = new Logger(PublishService.name);
  private readonly inflight = new Map<string, Promise<PublishResult>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly youtube: YouTubeClient,
    private readonly meta: MetaService,
    @Inject(PUBLISH_CONFIG) private readonly config: PublishConfig,
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly storage: StorageService,
  ) {}

  onModuleInit(): void {
    const youtube = this.youtube.readiness;
    if (youtube.ready) {
      this.logger.log(`Upload para o YouTube pronto${youtube.channelId ? ` no canal ${youtube.channelId}` : ''}`);
    } else {
      this.logger.warn(`Upload para o YouTube desligado, falta ${youtube.missing.join(', ')}`);
    }
    const meta = this.meta.status();
    if (!meta.ready) this.logger.warn(`Upload para a Meta desligado, falta ${meta.missing.join(', ')}`);
  }

  status(): PublishStatusReport {
    return { youtube: this.youtube.readiness, meta: this.meta.status() };
  }

  publishToYouTube(renderId: string): Promise<PublishResult> {
    return this.once(`youtube:${renderId}`, () => this.runYouTube(renderId));
  }

  publishToMeta(renderId: string): Promise<PublishResult> {
    return this.once(`meta:${renderId}`, () => this.runMeta(renderId));
  }

  async awaitMetaProcessing(renderId: string): Promise<boolean> {
    const render = await this.load(renderId, 'meta');
    if (!render.metaVideoId) {
      throw permanent('meta', HttpStatus.CONFLICT, `O render ${renderId} ainda nao foi enviado para a Meta.`, 'notUploaded');
    }
    return this.waitForMeta(render.metaVideoId);
  }

  private async runYouTube(renderId: string): Promise<PublishResult> {
    const render = await this.load(renderId, 'youtube');
    if (render.youtubeVideoId) {
      this.logger.log(`Render ${renderId} ja esta no YouTube como ${render.youtubeVideoId}, nada a subir`);
      return this.youtubeResult(renderId, render.youtubeVideoId, true);
    }
    this.youtube.assertReady();
    this.assertRendered(render, 'youtube');

    const ref = await this.variant(render, YOUTUBE_VARIANT, 'youtube');
    const copy = this.copy(render);
    const local = await this.materialize(ref, 'youtube');
    let uploaded: Awaited<ReturnType<YouTubeClient['upload']>>;
    try {
      uploaded = await this.youtube.upload({
        filePath: local.path,
        bytes: local.bytes,
        title: copy.title,
        description: copy.description,
        tags: copy.tags,
      });
    } finally {
      await local.release();
    }
    await this.claim(renderId, { youtubeVideoId: uploaded.videoId }, 'youtubeVideoId', uploaded.videoId);
    this.logger.log(
      `Render ${renderId} subiu para o YouTube como ${uploaded.videoId} (${uploaded.privacyStatus}, ${uploaded.chunks} chunk(s))`,
    );
    return this.youtubeResult(renderId, uploaded.videoId, false);
  }

  private async runMeta(renderId: string): Promise<PublishResult> {
    const render = await this.load(renderId, 'meta');
    if (render.metaVideoId) {
      this.logger.log(`Render ${renderId} ja esta na Meta como ${render.metaVideoId}, nada a subir`);
      return { renderId, platform: 'meta', videoId: render.metaVideoId, reused: true };
    }
    const readiness = this.meta.status();
    if (!readiness.ready) {
      this.logger.warn(`Render ${renderId} nao sobe para a Meta: falta ${readiness.missing.join(', ')}`);
      throw new MetaNotConfiguredException(readiness.missing);
    }
    this.assertRendered(render, 'meta');

    const ref = await this.variant(render, META_VARIANT, 'meta');
    const copy = this.copy(render);
    const uploaded = await this.uploadToMeta(ref, copy.title);
    await this.claim(renderId, { metaVideoId: uploaded.id }, 'metaVideoId', uploaded.id);
    this.logger.log(`Render ${renderId} subiu para a Meta como ${uploaded.id}`);
    const ready = await this.waitForMeta(uploaded.id);
    return { renderId, platform: 'meta', videoId: uploaded.id, reused: false, ready };
  }

  private async uploadToMeta(ref: VariantRef, name: string): Promise<{ id: string }> {
    if (this.fetchable(ref.url)) {
      try {
        return await this.meta.uploadVideo({ name, fileUrl: ref.url });
      } catch (caught) {
        if (caught instanceof HttpException && [401, 403].includes(caught.getStatus())) throw caught;
        this.logger.warn(`file_url recusado pela Meta (${(caught as Error).message}), tentando upload direto do arquivo`);
      }
    }
    const local = await this.materialize(ref, 'meta');
    try {
      return await this.meta.uploadVideo({ name, filePath: local.path, fileName: META_VARIANT, contentType: 'video/mp4' });
    } finally {
      await local.release();
    }
  }

  private async waitForMeta(videoId: string): Promise<boolean> {
    const { pollIntervalMs, pollMaxIntervalMs, pollBudgetMs } = this.config.meta;
    const deadline = Date.now() + pollBudgetMs;
    let wait = pollIntervalMs;
    while (Date.now() < deadline) {
      await sleep(Math.min(wait, Math.max(0, deadline - Date.now())));
      const status = await this.meta.videoStatus(videoId);
      if (status.ready) return true;
      if (status.phase === 'error') {
        throw permanent(
          'meta',
          HttpStatus.BAD_GATEWAY,
          `A Meta falhou ao processar o video ${videoId}: ${status.errors.join('; ') || 'sem detalhes'}`,
          'videoError',
        );
      }
      if (status.phase === 'expired') {
        throw permanent('meta', HttpStatus.GONE, `O video ${videoId} expirou na Meta antes de ficar pronto.`, 'videoExpired');
      }
      wait = Math.min(wait * 2, pollMaxIntervalMs);
    }
    this.logger.warn(`Video ${videoId} ainda processando na Meta depois de ${Math.round(pollBudgetMs / 1000)}s`);
    return false;
  }

  private async load(renderId: string, platform: PublishPlatform): Promise<RenderRow> {
    const render = await this.prisma.creativeRender.findUnique({
      where: { id: renderId },
      select: {
        id: true,
        status: true,
        format: true,
        filePath: true,
        youtubeVideoId: true,
        metaVideoId: true,
        linkId: true,
        link: { select: { label: true, url: true, platform: true, trailer: { select: { script: true } } } },
      },
    });
    if (!render) {
      throw permanent(platform, HttpStatus.NOT_FOUND, `O render ${renderId} nao existe.`, 'renderNotFound');
    }
    return render as RenderRow;
  }

  private assertRendered(render: RenderRow, platform: PublishPlatform): void {
    if (render.status !== 'READY') {
      throw permanent(
        platform,
        HttpStatus.CONFLICT,
        `O render ${render.id} esta em ${render.status}; so da para publicar depois que ele fica READY.`,
        'renderNotReady',
      );
    }
  }

  private async variant(render: RenderRow, name: string, platform: PublishPlatform): Promise<VariantRef> {
    if (!render.filePath) {
      throw permanent(platform, HttpStatus.CONFLICT, `O render ${render.id} nao gravou nenhum arquivo.`, 'missingFilePath');
    }
    const relative = render.filePath.replace(/\\/g, '/').replace(/[^/]+$/, name);
    if (this.storage.driver === 's3') return this.bucketVariant(render, relative, platform);

    const absolute = resolve(this.env.uploadsDir, relative);
    try {
      const info = await stat(absolute);
      if (!info.isFile() || info.size <= 0) {
        throw permanent(platform, HttpStatus.UNPROCESSABLE_ENTITY, `O arquivo ${relative} esta vazio.`, 'emptyFile');
      }
      return { relative, absolute, bytes: info.size, url: this.publicUrl(relative) };
    } catch (caught) {
      if (caught instanceof HttpException) throw caught;
      throw permanent(
        platform,
        HttpStatus.NOT_FOUND,
        `O arquivo ${relative} do render ${render.id} nao esta no disco: ${(caught as Error).message}`,
        'fileMissing',
      );
    }
  }

  private async bucketVariant(render: RenderRow, relative: string, platform: PublishPlatform): Promise<VariantRef> {
    let exists: boolean;
    try {
      exists = await this.storage.exists(relative);
    } catch (caught) {
      throw permanent(
        platform,
        HttpStatus.BAD_GATEWAY,
        `Nao deu para consultar ${relative} no bucket: ${(caught as Error).message}`,
        'storageUnavailable',
      );
    }
    if (!exists) {
      throw permanent(
        platform,
        HttpStatus.NOT_FOUND,
        `O objeto ${relative} do render ${render.id} nao esta no bucket.`,
        'fileMissing',
      );
    }
    return { relative, url: this.storage.publicUrl(relative) };
  }

  private async materialize(ref: VariantRef, platform: PublishPlatform): Promise<LocalCopy> {
    if (ref.absolute && ref.bytes) {
      return { path: ref.absolute, bytes: ref.bytes, release: async () => undefined };
    }
    const dir = await mkdtemp(join(tmpdir(), 'loopgate-publish-'));
    const path = join(dir, basename(ref.relative));
    const release = (): Promise<void> => rm(dir, { recursive: true, force: true });
    try {
      const object = await this.storage.get(ref.relative);
      await pipeline(object.body, createWriteStream(path));
      const info = await stat(path);
      if (info.size <= 0) {
        throw permanent(platform, HttpStatus.UNPROCESSABLE_ENTITY, `O objeto ${ref.relative} veio vazio do bucket.`, 'emptyFile');
      }
      this.logger.log(`Objeto ${ref.relative} baixado do bucket para ${path} (${info.size} bytes)`);
      return { path, bytes: info.size, release };
    } catch (caught) {
      await release();
      if (caught instanceof HttpException) throw caught;
      throw permanent(
        platform,
        HttpStatus.NOT_FOUND,
        `Nao deu para baixar ${ref.relative} do bucket: ${(caught as Error).message}`,
        'fileMissing',
      );
    }
  }

  private copy(render: RenderRow): CreativeCopy {
    const parsed = TrailerScriptSchema.safeParse(render.link.trailer?.script);
    const label = render.link.label?.trim();
    const script = parsed.success ? parsed.data : null;
    const title = script?.headline?.trim() || label || 'LoopGate';
    const tagline = script?.tagline?.trim() ?? '';
    const description = [tagline, render.link.url].filter((part) => part.length > 0).join('\n\n');
    return { title, description, tags: script?.hashtags ?? [] };
  }

  private publicUrl(relative: string): string {
    return `${this.env.publicUrl}/${this.env.apiPrefix}/uploads/${relative}`;
  }

  private fetchable(url: string): boolean {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:') return false;
      if (LOCAL_HOSTS.has(parsed.hostname)) return false;
      return !parsed.hostname.endsWith('.local');
    } catch {
      return false;
    }
  }

  private async claim(
    renderId: string,
    data: { youtubeVideoId?: string; metaVideoId?: string },
    column: 'youtubeVideoId' | 'metaVideoId',
    videoId: string,
  ): Promise<void> {
    const claimed = await this.prisma.creativeRender.updateMany({
      where: { id: renderId, [column]: null },
      data,
    });
    if (claimed.count === 0) {
      this.logger.warn(`Render ${renderId} ja tinha ${column} gravado quando ${videoId} subiu: possivel video duplicado`);
    }
  }

  private youtubeResult(renderId: string, videoId: string, reused: boolean): PublishResult {
    return { renderId, platform: 'youtube', videoId, reused, url: `https://www.youtube.com/watch?v=${videoId}` };
  }

  private once(key: string, run: () => Promise<PublishResult>): Promise<PublishResult> {
    const existing = this.inflight.get(key);
    if (existing) return existing;
    const started = run().finally(() => this.inflight.delete(key));
    this.inflight.set(key, started);
    return started;
  }
}
