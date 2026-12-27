import { NotFoundException } from '@nestjs/common';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ClaudeMediaProvider, PROVIDER_NAME, VIDEO_FORMAT, renderState } from './claude-media.provider.js';
import { MediaProviderException } from './media-provider.js';
import { localComposition, type ImageComposition } from './composition.schema.js';
import type { ClaudeComposerService } from './claude-composer.service.js';
import type { MediaProviderConfig } from './media-provider.config.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { RendersService } from '../renders/renders.service.js';
import type { StorageService } from '../storage/storage.types.js';
import type { TrailerService } from '../trailers/trailer.service.js';
import type { TrailerScript } from '../trailers/trailer.schema.js';
import type { ProfileAnalysis } from './profile-insight.schema.js';

const USER = '11111111-1111-4111-8111-111111111111';
const LINK = '33333333-3333-4333-8333-333333333333';

function config(overrides: Partial<MediaProviderConfig> = {}): MediaProviderConfig {
  return {
    imageWidth: 540,
    imageHeight: 675,
    imageQuality: 80,
    fontFamily: 'Noto Sans, sans-serif',
    maxImageBytes: 5 * 1024 * 1024,
    maxVideoBytes: 1024 * 1024,
    pollIntervalMs: 1,
    videoDeadlineMs: 10_000,
    workerEnabled: false,
    workerBatchSize: 2,
    ...overrides,
  };
}

function analysis(overrides: Partial<ProfileAnalysis> = {}): ProfileAnalysis {
  return {
    hasEnoughMaterial: true,
    missingContext: [],
    niche: 'confeitaria artesanal',
    subNiches: [],
    positioning: 'Confeitaria autoral',
    valueProposition: 'Bolos sob encomenda',
    audience: 'noivas em Sao Paulo',
    language: 'portugues do Brasil',
    toneOfVoice: 'acolhedor',
    visualIdentity: 'fundos claros',
    palette: ['#F2E8DC', '#8C5A3B'],
    formats: ['carrossel'],
    themes: [],
    editorialPreferences: [],
    narrativeStructure: '',
    recognizableTraits: [],
    summary: 'Confeitaria autoral em Sao Paulo',
    ...overrides,
  };
}

function script(): TrailerScript {
  return {
    mood: 'elegant',
    palette: ['#F2E8DC', '#8C5A3B'],
    headline: 'Doce Ateliê',
    tagline: 'Bolos sob encomenda',
    scenes: [
      { kind: 'title', text: 'Doce Ateliê', sub: null, items: null, value: null, emoji: null, media: null, mediaFit: null, durationMs: 5000 },
      { kind: 'statement', text: 'Bolos autorais', sub: null, items: null, value: null, emoji: null, media: null, mediaFit: null, durationMs: 5000 },
      { kind: 'cta', text: 'Abrir Instagram', sub: null, items: null, value: null, emoji: null, media: null, mediaFit: null, durationMs: 5000 },
    ],
    hashtags: [],
  };
}

const imageRequest = { jobId: 'job-1', userId: USER, prompt: 'Nicho: confeitaria', analysis: analysis() };
const videoRequest = { ...imageRequest, linkId: LINK, brief: 'mostre as encomendas' };

function linkRow() {
  return {
    id: LINK,
    platform: 'INSTAGRAM',
    label: 'Instagram',
    handle: 'doceatelie',
    url: 'https://instagram.com/doceatelie',
    preview: null,
    profile: {
      displayName: 'Doce Ateliê',
      headline: 'Confeitaria autoral',
      bio: 'Bolos sob encomenda',
      accentColor: '#8C5A3B',
      tasteNotes: null,
    },
  };
}

describe('ClaudeMediaProvider', () => {
  let composer: { compose: ReturnType<typeof vi.fn>; claudeEnabled: boolean };
  let trailers: { generate: ReturnType<typeof vi.fn> };
  let renders: { enqueue: ReturnType<typeof vi.fn> };
  let prisma: {
    link: { findFirst: ReturnType<typeof vi.fn> };
    linkTrailer: { upsert: ReturnType<typeof vi.fn> };
    creativeRender: { findUnique: ReturnType<typeof vi.fn> };
  };
  let storage: { get: ReturnType<typeof vi.fn> };

  const build = (providerConfig = config()) =>
    new ClaudeMediaProvider(
      composer as unknown as ClaudeComposerService,
      trailers as unknown as TrailerService,
      renders as unknown as RendersService,
      prisma as unknown as PrismaService,
      storage as unknown as StorageService,
      providerConfig,
    );

  beforeEach(() => {
    composer = {
      compose: vi.fn(async () => ({ composition: localComposition(analysis()), source: 'claude', model: 'claude-opus-5' })),
      claudeEnabled: true,
    };
    trailers = { generate: vi.fn(async () => ({ script: script(), source: 'claude', model: 'claude-opus-5' })) };
    renders = { enqueue: vi.fn(async () => ({ id: 'render-1', status: 'QUEUED' })) };
    prisma = {
      link: { findFirst: vi.fn(async () => linkRow()) },
      linkTrailer: { upsert: vi.fn(async () => ({ id: 'trailer-1' })) },
      creativeRender: { findUnique: vi.fn(async () => null) },
    };
    storage = { get: vi.fn(async () => ({ body: Readable.from([Buffer.from('mp4-bytes')]), contentType: 'video/mp4', bytes: 9 })) };
  });

  describe('image', () => {
    it('rasterizes the composition into a webp of the requested size', async () => {
      const file = await build().composeImage(imageRequest);
      expect(file.contentType).toBe('image/webp');
      expect(file.extension).toBe('webp');
      expect(file.bytes).toBeGreaterThan(0);
      expect(file.durationMs).toBeNull();
      const metadata = await sharp(file.data).metadata();
      expect(metadata.format).toBe('webp');
      expect(metadata.width).toBe(540);
      expect(metadata.height).toBe(675);
    }, 30_000);

    it('hands the prompt and the analysis to the composer', async () => {
      await build().composeImage(imageRequest);
      expect(composer.compose).toHaveBeenCalledWith({
        jobId: 'job-1',
        prompt: 'Nicho: confeitaria',
        analysis: analysis(),
      });
    }, 30_000);

    it('refuses a composition that rasterizes above the byte limit', async () => {
      await expect(build(config({ maxImageBytes: 1024 })).composeImage(imageRequest)).rejects.toBeInstanceOf(
        MediaProviderException,
      );
    }, 30_000);

    it('refuses a composition whose copy tries to smuggle markup into the file', async () => {
      const hostile = {
        ...localComposition(analysis()),
        headline: '</text><script>fetch("https://evil.example")</script>',
      } as ImageComposition;
      composer.compose.mockResolvedValue({ composition: hostile, source: 'claude', model: 'claude-opus-5' });
      const file = await build().composeImage(imageRequest);
      expect(file.data.toString('latin1')).not.toContain('<script');
      expect(file.data.toString('latin1')).not.toContain('evil.example');
    }, 30_000);

    it('works with the local composition when there is no Claude key', async () => {
      composer.compose.mockResolvedValue({ composition: localComposition(null), source: 'local', model: null });
      composer.claudeEnabled = false;
      const file = await build().composeImage(imageRequest);
      expect(file.bytes).toBeGreaterThan(0);
    }, 30_000);
  });

  describe('video', () => {
    it('writes the script on the link and puts it in the render queue', async () => {
      const handle = await build().startVideo(videoRequest);
      expect(trailers.generate).toHaveBeenCalledWith(
        expect.objectContaining({ platform: 'INSTAGRAM', displayName: 'Doce Ateliê', mode: 'standard' }),
      );
      expect(prisma.linkTrailer.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ where: { linkId: LINK } }),
      );
      expect(renders.enqueue).toHaveBeenCalledWith(LINK, script(), VIDEO_FORMAT, 15_000);
      expect(handle).toEqual({ provider: PROVIDER_NAME, providerJobId: 'render-1', state: 'PENDING' });
    });

    it('passes the brief and the analysis along as the notes of the script', async () => {
      await build().startVideo(videoRequest);
      const context = trailers.generate.mock.calls[0]![0] as { notes: string | null };
      expect(context.notes).toContain('mostre as encomendas');
      expect(context.notes).toContain('Confeitaria autoral em Sao Paulo');
    });

    it('refuses a link that is not the caller own', async () => {
      prisma.link.findFirst.mockResolvedValue(null);
      await expect(build().startVideo(videoRequest)).rejects.toBeInstanceOf(NotFoundException);
      expect(renders.enqueue).not.toHaveBeenCalled();
    });

    it('maps the render status onto the generation state', () => {
      expect(renderState('QUEUED')).toBe('PENDING');
      expect(renderState('RENDERING')).toBe('RUNNING');
      expect(renderState('READY')).toBe('SUCCEEDED');
      expect(renderState('FAILED')).toBe('FAILED');
      expect(renderState(undefined)).toBe('FAILED');
    });

    it('reports the render as running while it is not ready', async () => {
      prisma.creativeRender.findUnique.mockResolvedValue({ status: 'RENDERING', filePath: null, error: null });
      await expect(build().status('render-1')).resolves.toEqual({ state: 'RUNNING', fileRef: null, error: null });
    });

    it('reports the render as succeeded only when it has a file', async () => {
      prisma.creativeRender.findUnique.mockResolvedValue({ status: 'READY', filePath: 'renders/render-1/meta.mp4', error: null });
      await expect(build().status('render-1')).resolves.toEqual({ state: 'SUCCEEDED', fileRef: 'render-1', error: null });
    });

    it('turns a ready render with no file into a failure', async () => {
      prisma.creativeRender.findUnique.mockResolvedValue({ status: 'READY', filePath: null, error: null });
      await expect(build().status('render-1')).resolves.toMatchObject({ state: 'FAILED', fileRef: null });
    });

    it('carries the render error to the generation', async () => {
      prisma.creativeRender.findUnique.mockResolvedValue({ status: 'FAILED', filePath: null, error: 'ffmpeg caiu' });
      await expect(build().status('render-1')).resolves.toEqual({ state: 'FAILED', fileRef: null, error: 'ffmpeg caiu' });
    });

    it('reports a render that disappeared', async () => {
      prisma.creativeRender.findUnique.mockResolvedValue(null);
      await expect(build().status('render-1')).resolves.toMatchObject({ state: 'FAILED' });
    });

    it('never cancels the render, because a campaign may be using it', async () => {
      await expect(build().cancel('render-1')).resolves.toBeUndefined();
      expect(prisma.creativeRender.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('download', () => {
    it('pulls the mp4 out of the bucket with the render metadata', async () => {
      prisma.creativeRender.findUnique.mockResolvedValue({
        status: 'READY',
        filePath: 'renders/render-1/meta.mp4',
        bytes: 9,
        durationMs: 15_000,
        width: 1080,
        height: 1920,
      });
      const file = await build().download('render-1', 'VIDEO');
      expect(storage.get).toHaveBeenCalledWith('renders/render-1/meta.mp4');
      expect(file.contentType).toBe('video/mp4');
      expect(file.extension).toBe('mp4');
      expect(file.durationMs).toBe(15_000);
      expect(file.width).toBe(1080);
      expect(file.data.toString()).toBe('mp4-bytes');
    });

    it('refuses a render that is not ready', async () => {
      prisma.creativeRender.findUnique.mockResolvedValue({ status: 'RENDERING', filePath: null, bytes: null, durationMs: null, width: null, height: null });
      await expect(build().download('render-1', 'VIDEO')).rejects.toBeInstanceOf(MediaProviderException);
    });

    it('refuses a render that is bigger than the limit before reading it', async () => {
      prisma.creativeRender.findUnique.mockResolvedValue({
        status: 'READY',
        filePath: 'renders/render-1/meta.mp4',
        bytes: 2 * 1024 * 1024,
        durationMs: 15_000,
        width: 1080,
        height: 1920,
      });
      await expect(build().download('render-1', 'VIDEO')).rejects.toBeInstanceOf(MediaProviderException);
      expect(storage.get).not.toHaveBeenCalled();
    });

    it('stops reading when the stream passes the limit', async () => {
      prisma.creativeRender.findUnique.mockResolvedValue({
        status: 'READY',
        filePath: 'renders/render-1/meta.mp4',
        bytes: null,
        durationMs: 15_000,
        width: 1080,
        height: 1920,
      });
      storage.get.mockResolvedValue({
        body: Readable.from([Buffer.alloc(600), Buffer.alloc(600)]),
        contentType: 'video/mp4',
        bytes: null,
      });
      await expect(build(config({ maxVideoBytes: 1000 })).download('render-1', 'VIDEO')).rejects.toBeInstanceOf(
        MediaProviderException,
      );
    });

    it('refuses an empty file', async () => {
      prisma.creativeRender.findUnique.mockResolvedValue({
        status: 'READY',
        filePath: 'renders/render-1/meta.mp4',
        bytes: 0,
        durationMs: 15_000,
        width: 1080,
        height: 1920,
      });
      storage.get.mockResolvedValue({ body: Readable.from([]), contentType: 'video/mp4', bytes: 0 });
      await expect(build().download('render-1', 'VIDEO')).rejects.toBeInstanceOf(MediaProviderException);
    });

    it('has nothing to download for an image, because the image never left the process', async () => {
      await expect(build().download('render-1', 'IMAGE')).rejects.toBeInstanceOf(MediaProviderException);
    });
  });
});
