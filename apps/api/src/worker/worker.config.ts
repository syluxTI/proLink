import { hostname } from 'node:os';
import { resolve } from 'node:path';

export interface VariantConfig {
  crf: number;
  preset: string;
  gop: number;
}

export type CaptureFormat = 'jpeg' | 'png';

export interface WorkerConfig {
  workerId: string;
  uploadsDir: string;
  outputSubdir: string;
  renderUrl: string;
  fps: number;
  pollIntervalMs: number;
  jobTimeoutMs: number;
  navigationTimeoutMs: number;
  frameTimeoutMs: number;
  shutdownGraceMs: number;
  chromiumPath: string;
  chromiumSandbox: boolean;
  ffmpegPath: string;
  ffprobePath: string;
  captureFormat: CaptureFormat;
  captureQuality: number;
  encodeThreads: number;
  youtube: VariantConfig;
  meta: VariantConfig;
}

function text(raw: NodeJS.ProcessEnv, key: string, fallback: string): string {
  return raw[key]?.trim() || fallback;
}

function integer(raw: NodeJS.ProcessEnv, key: string, fallback: number, min: number, max: number): number {
  const value = raw[key]?.trim();
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new Error(`A variavel ${key} deve ser um inteiro entre ${min} e ${max}`);
  }
  return parsed;
}

function captureFormat(raw: NodeJS.ProcessEnv, key: string, fallback: CaptureFormat): CaptureFormat {
  const value = raw[key]?.trim().toLowerCase();
  if (!value) return fallback;
  if (value !== 'jpeg' && value !== 'png') {
    throw new Error(`A variavel ${key} aceita apenas jpeg ou png`);
  }
  return value;
}

function flag(raw: NodeJS.ProcessEnv, key: string, fallback: boolean): boolean {
  const value = raw[key]?.trim().toLowerCase();
  if (!value) return fallback;
  return value === 'true' || value === '1';
}

export function loadWorkerConfig(raw: NodeJS.ProcessEnv = process.env): WorkerConfig {
  const base = text(raw, 'RENDER_BASE_URL', 'http://web:8080').replace(/\/+$/, '');
  const route = `/${text(raw, 'RENDER_ROUTE', '_render/trailer').replace(/^\/+/, '')}`;
  let renderUrl: string;
  try {
    renderUrl = new URL(`${base}${route}`).toString();
  } catch {
    throw new Error('RENDER_BASE_URL precisa ser uma URL absoluta, ex. http://web:8080');
  }
  const fps = integer(raw, 'RENDER_FPS', 30, 1, 60);

  return {
    workerId: text(raw, 'RENDER_WORKER_ID', `${hostname()}-${process.pid}`),
    uploadsDir: resolve(text(raw, 'UPLOADS_DIR', './uploads')),
    outputSubdir: text(raw, 'RENDER_OUTPUT_SUBDIR', 'renders').replace(/^\/+|\/+$/g, ''),
    renderUrl,
    fps,
    pollIntervalMs: integer(raw, 'RENDER_POLL_INTERVAL_MS', 5_000, 250, 300_000),
    jobTimeoutMs: integer(raw, 'RENDER_JOB_TIMEOUT_MS', 600_000, 30_000, 3_600_000),
    navigationTimeoutMs: integer(raw, 'RENDER_NAV_TIMEOUT_MS', 45_000, 5_000, 300_000),
    frameTimeoutMs: integer(raw, 'RENDER_FRAME_TIMEOUT_MS', 20_000, 1_000, 120_000),
    shutdownGraceMs: integer(raw, 'RENDER_SHUTDOWN_GRACE_MS', 30_000, 1_000, 120_000),
    chromiumPath: text(raw, 'CHROMIUM_PATH', '/usr/bin/chromium'),
    chromiumSandbox: flag(raw, 'CHROMIUM_SANDBOX', false),
    ffmpegPath: text(raw, 'FFMPEG_PATH', 'ffmpeg'),
    ffprobePath: text(raw, 'FFPROBE_PATH', 'ffprobe'),
    captureFormat: captureFormat(raw, 'RENDER_CAPTURE_FORMAT', 'jpeg'),
    captureQuality: integer(raw, 'RENDER_CAPTURE_QUALITY', 95, 1, 100),
    encodeThreads: integer(raw, 'RENDER_ENCODE_THREADS', 1, 1, 32),
    youtube: {
      crf: integer(raw, 'RENDER_YOUTUBE_CRF', 18, 0, 51),
      preset: text(raw, 'RENDER_YOUTUBE_PRESET', 'slow'),
      gop: integer(raw, 'RENDER_YOUTUBE_GOP', Math.max(1, Math.round(fps / 2)), 1, 600),
    },
    meta: {
      crf: integer(raw, 'RENDER_META_CRF', 20, 0, 51),
      preset: text(raw, 'RENDER_META_PRESET', 'slow'),
      gop: integer(raw, 'RENDER_META_GOP', fps * 2, 1, 600),
    },
  };
}
