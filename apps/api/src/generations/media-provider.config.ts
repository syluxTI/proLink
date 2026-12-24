import { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES } from '../storage/storage.keys.js';

export const MEDIA_PROVIDER_CONFIG = Symbol('MEDIA_PROVIDER_CONFIG');

export const DEFAULT_IMAGE_WIDTH = 1080;
export const DEFAULT_IMAGE_HEIGHT = 1350;
export const DEFAULT_IMAGE_QUALITY = 90;
export const DEFAULT_FONT_STACK = 'Noto Sans, DejaVu Sans, Liberation Sans, sans-serif';

const FONT_STACK = /^[A-Za-z0-9 ,'-]{3,160}$/;

export interface MediaProviderConfig {
  imageWidth: number;
  imageHeight: number;
  imageQuality: number;
  fontFamily: string;
  maxImageBytes: number;
  maxVideoBytes: number;
  pollIntervalMs: number;
  videoDeadlineMs: number;
  workerEnabled: boolean;
  workerBatchSize: number;
}

function int(raw: NodeJS.ProcessEnv, key: string, fallback: number, min: number, max: number): number {
  const value = raw[key]?.trim();
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new Error(`Environment variable ${key} must be an integer between ${min} and ${max}`);
  }
  return parsed;
}

function bool(raw: NodeJS.ProcessEnv, key: string, fallback: boolean): boolean {
  const value = raw[key]?.trim().toLowerCase();
  if (!value) return fallback;
  return value === 'true' || value === '1';
}

function fontStack(raw: NodeJS.ProcessEnv, key: string, fallback: string): string {
  const value = raw[key]?.trim() || fallback;
  if (!FONT_STACK.test(value)) {
    throw new Error(`Environment variable ${key} must be a plain font stack such as "Noto Sans, sans-serif"`);
  }
  return value;
}

export function loadMediaProviderConfig(raw: NodeJS.ProcessEnv = process.env): MediaProviderConfig {
  return {
    imageWidth: int(raw, 'GENERATION_IMAGE_WIDTH', DEFAULT_IMAGE_WIDTH, 320, 4096),
    imageHeight: int(raw, 'GENERATION_IMAGE_HEIGHT', DEFAULT_IMAGE_HEIGHT, 320, 4096),
    imageQuality: int(raw, 'GENERATION_IMAGE_QUALITY', DEFAULT_IMAGE_QUALITY, 40, 100),
    fontFamily: fontStack(raw, 'GENERATION_IMAGE_FONT', DEFAULT_FONT_STACK),
    maxImageBytes: int(raw, 'GENERATION_MAX_IMAGE_BYTES', MAX_IMAGE_BYTES, 1024, MAX_IMAGE_BYTES),
    maxVideoBytes: int(raw, 'GENERATION_MAX_VIDEO_BYTES', MAX_VIDEO_BYTES, 1024, MAX_VIDEO_BYTES),
    pollIntervalMs: int(raw, 'GENERATION_POLL_INTERVAL_MS', 5_000, 500, 60_000),
    videoDeadlineMs: int(raw, 'GENERATION_VIDEO_DEADLINE_MS', 900_000, 10_000, 1_500_000),
    workerEnabled: bool(raw, 'GENERATION_WORKER_ENABLED', true),
    workerBatchSize: int(raw, 'GENERATION_WORKER_BATCH', 2, 1, 10),
  };
}
