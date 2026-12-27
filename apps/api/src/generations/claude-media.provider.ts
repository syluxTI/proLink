import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import sharp from 'sharp';
import { PrismaService } from '../prisma/prisma.service.js';
import { RendersService } from '../renders/renders.service.js';
import { StorageService } from '../storage/storage.types.js';
import { TrailerService } from '../trailers/trailer.service.js';
import { trailerTotalMs, type TrailerScript } from '../trailers/trailer.schema.js';
import type { RenderFormat } from '../renders/render.hash.js';
import type { LinkPreview } from '../trailers/preview.service.js';
import type { MediaKind, Platform } from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import { MEDIA_PROVIDER_CONFIG, type MediaProviderConfig } from './media-provider.config.js';
import { ClaudeComposerService } from './claude-composer.service.js';
import { renderCompositionSvg, UnsafeSvgError } from './composition.svg.js';
import { CompositionRejectedError } from './composition.schema.js';
import {
  MediaProviderException,
  type MediaGenerationFile,
  type MediaGenerationHandle,
  type MediaGenerationProvider,
  type MediaGenerationRequest,
  type MediaGenerationStatus,
  type MediaJobState,
  type MediaVideoRequest,
} from './media-provider.js';

export const PROVIDER_NAME = 'claude-composition';
export const VIDEO_FORMAT: RenderFormat = '9:16';

const STATE_BY_RENDER_STATUS: Record<string, MediaJobState> = {
  QUEUED: 'PENDING',
  RENDERING: 'RUNNING',
  READY: 'SUCCEEDED',
  FAILED: 'FAILED',
};

export function renderState(status: string | undefined): MediaJobState {
  if (!status) return 'FAILED';
  return STATE_BY_RENDER_STATUS[status] ?? 'PENDING';
}

@Injectable()
export class ClaudeMediaProvider implements MediaGenerationProvider {
  readonly name = PROVIDER_NAME;
  private readonly logger = new Logger(ClaudeMediaProvider.name);

  constructor(
    private readonly composer: ClaudeComposerService,
    private readonly trailers: TrailerService,
    private readonly renders: RendersService,
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    @Inject(MEDIA_PROVIDER_CONFIG) private readonly config: MediaProviderConfig,
  ) {}

  async composeImage(request: MediaGenerationRequest): Promise<MediaGenerationFile> {
    const { composition, source, model } = await this.composer.compose({
      jobId: request.jobId,
      prompt: request.prompt,
      analysis: request.analysis,
    });
    let svg: string;
    try {
      svg = renderCompositionSvg(composition, {
        width: this.config.imageWidth,
        height: this.config.imageHeight,
        fontFamily: this.config.fontFamily,
      });
    } catch (error) {
      if (error instanceof UnsafeSvgError || error instanceof CompositionRejectedError) {
        throw new MediaProviderException(this.name, 'composição', error.message);
      }
      throw error;
    }
    let data: Buffer;
    try {
      data = await sharp(Buffer.from(svg, 'utf8')).webp({ quality: this.config.imageQuality }).toBuffer();
    } catch (error) {
      throw new MediaProviderException(this.name, 'rasterização', (error as Error).message);
    }
    if (data.byteLength === 0) {
      throw new MediaProviderException(this.name, 'rasterização', 'a composição virou um arquivo vazio');
    }
    if (data.byteLength > this.config.maxImageBytes) {
      throw new MediaProviderException(
        this.name,
        'rasterização',
        `a composição ficou com ${data.byteLength} bytes, acima do limite de ${this.config.maxImageBytes}`,
      );
    }
    this.logger.log(
      `Geração ${request.jobId} virou uma composição ${composition.layout}/${composition.mood} de ${source}${model ? ` (${model})` : ''} com ${data.byteLength} bytes`,
    );
    return {
      data,
      contentType: 'image/webp',
      extension: 'webp',
      bytes: data.byteLength,
      width: this.config.imageWidth,
      height: this.config.imageHeight,
      durationMs: null,
    };
  }

  async startVideo(request: MediaVideoRequest): Promise<MediaGenerationHandle> {
    const link = await this.prisma.link.findFirst({
      where: { id: request.linkId, profile: { userId: request.userId } },
      select: {
        id: true,
        platform: true,
        label: true,
        handle: true,
        url: true,
        preview: true,
        coverUrl: true,
        autoCoverUrl: true,
        profile: {
          select: { displayName: true, headline: true, bio: true, accentColor: true, tasteNotes: true, avatarUrl: true },
        },
      },
    });
    if (!link) throw new NotFoundException('Rede não encontrada para gerar o vídeo.');
    const script = await this.scriptFor(link, request);
    await this.prisma.linkTrailer.upsert({
      where: { linkId: link.id },
      create: {
        linkId: link.id,
        status: 'READY',
        source: this.composer.claudeEnabled ? 'claude' : 'local',
        script: script as unknown as Prisma.InputJsonValue,
        notes: request.brief,
      },
      update: {
        status: 'READY',
        source: this.composer.claudeEnabled ? 'claude' : 'local',
        script: script as unknown as Prisma.InputJsonValue,
        notes: request.brief,
        error: null,
      },
    });
    const render = await this.renders.enqueue(link.id, script, VIDEO_FORMAT, trailerTotalMs(script));
    this.logger.log(`Geração ${request.jobId} entrou na fila de render como ${render.id} (${VIDEO_FORMAT})`);
    return { provider: this.name, providerJobId: render.id, state: renderState(render.status) };
  }

  async status(providerJobId: string): Promise<MediaGenerationStatus> {
    const render = await this.prisma.creativeRender.findUnique({
      where: { id: providerJobId },
      select: { status: true, filePath: true, error: true },
    });
    if (!render) {
      return { state: 'FAILED', fileRef: null, error: 'o render do vídeo não existe mais' };
    }
    const state = renderState(render.status);
    if (state === 'SUCCEEDED') {
      if (!render.filePath) {
        return { state: 'FAILED', fileRef: null, error: 'o render terminou sem arquivo final' };
      }
      return { state, fileRef: providerJobId, error: null };
    }
    return { state, fileRef: null, error: state === 'FAILED' ? (render.error ?? 'o render do vídeo falhou') : null };
  }

  async cancel(providerJobId: string): Promise<void> {
    this.logger.log(
      `Geração desligada do render ${providerJobId}: o render segue na fila porque pode estar servindo a uma campanha`,
    );
  }

  async download(fileRef: string, kind: MediaKind): Promise<MediaGenerationFile> {
    if (kind !== 'VIDEO') {
      throw new MediaProviderException(this.name, 'download', `não há arquivo remoto para ${kind}`);
    }
    const render = await this.prisma.creativeRender.findUnique({
      where: { id: fileRef },
      select: { status: true, filePath: true, bytes: true, durationMs: true, width: true, height: true },
    });
    if (!render?.filePath || render.status !== 'READY') {
      throw new MediaProviderException(this.name, 'download', 'o render do vídeo não está pronto');
    }
    if (render.bytes !== null && render.bytes > this.config.maxVideoBytes) {
      throw new MediaProviderException(
        this.name,
        'download',
        `o vídeo tem ${render.bytes} bytes, acima do limite de ${this.config.maxVideoBytes}`,
      );
    }
    const data = await this.read(render.filePath);
    return {
      data,
      contentType: 'video/mp4',
      extension: 'mp4',
      bytes: data.byteLength,
      width: render.width,
      height: render.height,
      durationMs: render.durationMs,
    };
  }

  private async read(key: string): Promise<Buffer> {
    const object = await this.storage.get(key).catch((error: unknown) => {
      throw new MediaProviderException(this.name, 'download', (error as Error).message);
    });
    if (object.bytes !== null && object.bytes > this.config.maxVideoBytes) {
      throw new MediaProviderException(
        this.name,
        'download',
        `o vídeo tem ${object.bytes} bytes, acima do limite de ${this.config.maxVideoBytes}`,
      );
    }
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of object.body) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as ArrayBufferLike);
      total += buffer.byteLength;
      if (total > this.config.maxVideoBytes) {
        object.body.destroy();
        throw new MediaProviderException(
          this.name,
          'download',
          `o vídeo passou do limite de ${this.config.maxVideoBytes} bytes durante a leitura`,
        );
      }
      chunks.push(buffer);
    }
    if (total === 0) {
      throw new MediaProviderException(this.name, 'download', 'o vídeo do bucket veio vazio');
    }
    return Buffer.concat(chunks, total);
  }

  private async scriptFor(
    link: {
      platform: Platform;
      label: string | null;
      handle: string | null;
      url: string;
      preview: unknown;
      coverUrl?: string | null;
      autoCoverUrl?: string | null;
      profile: {
        displayName: string;
        headline: string | null;
        bio: string | null;
        accentColor: string;
        tasteNotes: string | null;
        avatarUrl?: string | null;
      };
    },
    request: MediaVideoRequest,
  ): Promise<TrailerScript> {
    const notes = [request.brief, request.analysis?.summary, request.analysis?.valueProposition]
      .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
      .join(' — ')
      .slice(0, 600);
    const result = await this.trailers.generate({
      displayName: link.profile.displayName,
      headline: link.profile.headline,
      bio: link.profile.bio,
      accentColor: link.profile.accentColor,
      tasteNotes: link.profile.tasteNotes,
      platform: link.platform,
      label: link.label,
      handle: link.handle,
      url: link.url,
      preview: (link.preview as LinkPreview | null) ?? null,
      pageText: null,
      notes: notes.length > 0 ? notes : null,
      mode: 'standard',
      avatarUrl: link.profile.avatarUrl ?? null,
      coverUrl: link.coverUrl ?? null,
      autoCoverUrl: link.autoCoverUrl ?? null,
    });
    return result.script;
  }
}
