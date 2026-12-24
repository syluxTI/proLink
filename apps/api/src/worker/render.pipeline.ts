import { Logger } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import { mkdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { PrismaService } from '../prisma/prisma.service.js';
import { scriptHash } from '../renders/render.hash.js';
import { StorageService } from '../storage/storage.types.js';
import { TrailerScriptSchema, type TrailerScript } from '../trailers/trailer.schema.js';
import { TrailerCapturer } from './capture.js';
import { encodeDeliverables, probeOutput, type StreamProbe } from './ffmpeg.js';
import { resolveFormat } from './formats.js';
import { assertDeliverable, inspectMp4 } from './mp4-atoms.js';
import type { RenderJob, RenderResult } from './render-queue.js';
import type { WorkerConfig } from './worker.config.js';

interface RenderSource {
  script: TrailerScript;
  platform: string;
}

const ARTIFACT_CONTENT_TYPES: Readonly<Record<string, string>> = {
  'youtube.mp4': 'video/mp4',
  'meta.mp4': 'video/mp4',
  'thumb.jpg': 'image/jpeg',
};

export interface RenderArtifacts extends RenderResult {
  youtubeFilePath: string;
  metaFilePath: string;
  thumbnailPath: string;
  frames: number;
}

export class RenderPipeline {
  private readonly logger = new Logger(RenderPipeline.name);

  constructor(
    private readonly config: WorkerConfig,
    private readonly capturer: TrailerCapturer,
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  private async publish(outputDir: string, relativeDir: string, name: string): Promise<void> {
    const file = join(outputDir, name);
    const info = await stat(file);
    await this.storage.put(`${relativeDir}/${name}`, createReadStream(file), {
      contentType: ARTIFACT_CONTENT_TYPES[name] ?? 'application/octet-stream',
      contentLength: info.size,
    });
  }

  async run(job: RenderJob, signal: AbortSignal): Promise<RenderArtifacts> {
    const { format, spec } = resolveFormat(job.format);
    const source = await this.loadSource(job.linkId, job.scriptHash);
    const relativeDir = `${this.config.outputSubdir}/${job.id}`;
    const outputDir = join(this.config.uploadsDir, this.config.outputSubdir, job.id);
    const youtubeFile = join(outputDir, 'youtube.mp4');
    const metaFile = join(outputDir, 'meta.mp4');
    const thumbFile = join(outputDir, 'thumb.jpg');

    try {
      await mkdir(outputDir, { recursive: true });
      const startedAt = Date.now();
      let frames = 0;
      let capturedAt = startedAt;
      await encodeDeliverables({
        ffmpegPath: this.config.ffmpegPath,
        fps: this.config.fps,
        frameCodec: this.config.captureFormat === 'jpeg' ? 'mjpeg' : 'png',
        threads: this.config.encodeThreads,
        targets: [
          { output: youtubeFile, variant: this.config.youtube },
          { output: metaFile, variant: this.config.meta },
        ],
        thumbnail: thumbFile,
        signal,
        produce: async (sink) => {
          const captured = await this.capturer.capture({
            script: source.script,
            platform: source.platform,
            format,
            spec,
            signal,
            onFrame: (frame) => sink.write(frame),
          });
          frames = captured.frames;
          capturedAt = Date.now();
        },
      });
      this.logger.log(
        `Render ${job.id} (${job.format}) capturou ${frames} frames em ${capturedAt - startedAt}ms; ` +
          `encode em passe unico fechou ${Date.now() - startedAt}ms depois do inicio`,
      );

      const youtubeProbe = await probeOutput(this.config.ffprobePath, youtubeFile);
      const metaProbe = await probeOutput(this.config.ffprobePath, metaFile);
      this.assertVariant('youtube.mp4', youtubeProbe, spec.outputWidth, spec.outputHeight);
      this.assertVariant('meta.mp4', metaProbe, spec.outputWidth, spec.outputHeight);

      const youtubeAtoms = await inspectMp4(youtubeFile);
      const metaAtoms = await inspectMp4(metaFile);
      assertDeliverable('youtube.mp4', youtubeAtoms, youtubeProbe.videoStartMs);
      assertDeliverable('meta.mp4', metaAtoms, metaProbe.videoStartMs);

      const drift = Math.abs(metaProbe.durationMs - job.targetDurationMs);
      if (drift > 1_000) {
        this.logger.warn(
          `Render ${job.id} saiu com ${metaProbe.durationMs}ms contra ${job.targetDurationMs}ms pedidos (${drift}ms de diferenca)`,
        );
      }

      if (this.storage.driver === 's3') {
        for (const name of Object.keys(ARTIFACT_CONTENT_TYPES)) {
          await this.publish(outputDir, relativeDir, name);
        }
        await rm(outputDir, { recursive: true, force: true });
        this.logger.log(`Render ${job.id} subiu youtube.mp4, meta.mp4 e thumb.jpg para ${relativeDir} no bucket`);
      }

      return {
        filePath: `${relativeDir}/meta.mp4`,
        bytes: metaAtoms.bytes,
        durationMs: metaProbe.durationMs,
        width: metaProbe.width,
        height: metaProbe.height,
        youtubeFilePath: `${relativeDir}/youtube.mp4`,
        metaFilePath: `${relativeDir}/meta.mp4`,
        thumbnailPath: `${relativeDir}/thumb.jpg`,
        frames,
      };
    } catch (error) {
      await rm(outputDir, { recursive: true, force: true });
      throw error;
    }
  }

  private async loadSource(linkId: string, expectedHash: string): Promise<RenderSource> {
    const link = await this.prisma.link.findUnique({
      where: { id: linkId },
      select: { platform: true, trailer: { select: { script: true } } },
    });
    if (!link) {
      throw new Error(`O link ${linkId} nao existe mais`);
    }
    if (!link.trailer?.script) {
      throw new Error(`O link ${linkId} nao tem roteiro de trailer salvo`);
    }
    const parsed = TrailerScriptSchema.safeParse(link.trailer.script);
    if (!parsed.success) {
      throw new Error(`O roteiro do link ${linkId} nao bate com o schema: ${parsed.error.issues[0]?.message ?? 'invalido'}`);
    }
    const current = scriptHash(parsed.data);
    if (current !== expectedHash) {
      throw new Error(`O roteiro do link ${linkId} mudou depois de entrar na fila (${expectedHash} virou ${current})`);
    }
    return { script: parsed.data, platform: link.platform };
  }

  private assertVariant(label: string, probe: StreamProbe, width: number, height: number): void {
    if (probe.width !== width || probe.height !== height) {
      throw new Error(`O ${label} saiu ${probe.width}x${probe.height} em vez de ${width}x${height}`);
    }
    if (probe.pixelFormat !== 'yuv420p') {
      throw new Error(`O ${label} saiu em ${probe.pixelFormat} em vez de yuv420p`);
    }
    if (!probe.profile.toLowerCase().includes('high')) {
      throw new Error(`O ${label} saiu no perfil ${probe.profile} em vez de High`);
    }
    if (probe.fieldOrder !== 'progressive' && probe.fieldOrder !== 'unknown') {
      throw new Error(`O ${label} saiu entrelacado (${probe.fieldOrder})`);
    }
    if (probe.audioCodec !== 'aac' || probe.audioChannels !== 2 || probe.audioSampleRate !== 48_000) {
      throw new Error(
        `O ${label} saiu sem a trilha AAC silenciosa esperada (${probe.audioCodec ?? 'sem audio'}, ${probe.audioChannels ?? 0}ch, ${probe.audioSampleRate ?? 0}Hz)`,
      );
    }
    const startToleranceMs = 100;
    if (probe.videoStartMs > startToleranceMs || probe.audioStartMs > startToleranceMs) {
      throw new Error(
        `O ${label} comecou em ${probe.videoStartMs}ms de video e ${probe.audioStartMs}ms de audio: sobrou atraso no container`,
      );
    }
    if (probe.videoStartMs !== 0 || probe.audioStartMs !== 0) {
      this.logger.warn(
        `O ${label} comecou em ${probe.videoStartMs}ms de video e ${probe.audioStartMs}ms de audio: atraso de reordenacao de B-frames, dentro da tolerancia`,
      );
    }
  }
}
