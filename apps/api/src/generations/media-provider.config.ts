import { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES } from '../storage/storage.keys.js';

export const MEDIA_PROVIDER_CONFIG = Symbol('MEDIA_PROVIDER_CONFIG');

export const MEDIA_PROVIDERS = ['replicate'] as const;
export type MediaProviderName = (typeof MEDIA_PROVIDERS)[number];

export const DEFAULT_MEDIA_BASE_URL = 'https://api.replicate.com';
export const DEFAULT_IMAGE_MODEL = 'black-forest-labs/flux-1.1-pro';
export const DEFAULT_VIDEO_MODEL = 'minimax/video-01';

const MODEL_SLUG = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/i;

export interface MediaProviderConfig {
  provider: MediaProviderName;
  apiKey?: string;
  baseUrl: string;
  imageModel: string;
  videoModel: string;
  requestTimeoutMs: number;
  pollIntervalMs: number;
  imageDeadlineMs: number;
  videoDeadlineMs: number;
  maxImageBytes: number;
  maxVideoBytes: number;
  workerEnabled: boolean;
  workerBatchSize: number;
}

export interface MediaProviderReadiness {
  ready: boolean;
  provider: MediaProviderName;
  imageModel: string;
  videoModel: string;
  missing: string[];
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

function model(raw: NodeJS.ProcessEnv, key: string, fallback: string): string {
  const value = raw[key]?.trim() || fallback;
  if (!MODEL_SLUG.test(value)) {
    throw new Error(`Environment variable ${key} must look like owner/model-name`);
  }
  return value;
}

export function loadMediaProviderConfig(raw: NodeJS.ProcessEnv = process.env): MediaProviderConfig {
  const provider = (raw.MEDIA_PROVIDER?.trim().toLowerCase() || 'replicate') as MediaProviderName;
  if (!(MEDIA_PROVIDERS as readonly string[]).includes(provider)) {
    throw new Error(`MEDIA_PROVIDER must be one of ${MEDIA_PROVIDERS.join(', ')}`);
  }
  const baseUrlRaw = raw.MEDIA_PROVIDER_BASE_URL?.trim() || DEFAULT_MEDIA_BASE_URL;
  let baseUrl: URL;
  try {
    baseUrl = new URL(baseUrlRaw);
  } catch {
    throw new Error('MEDIA_PROVIDER_BASE_URL must be a valid URL');
  }
  if (baseUrl.protocol !== 'https:' && baseUrl.hostname !== 'localhost') {
    throw new Error('MEDIA_PROVIDER_BASE_URL must use https');
  }
  return {
    provider,
    apiKey: raw.MEDIA_PROVIDER_API_KEY?.trim() || undefined,
    baseUrl: baseUrl.toString().replace(/\/+$/, ''),
    imageModel: model(raw, 'MEDIA_PROVIDER_IMAGE_MODEL', DEFAULT_IMAGE_MODEL),
    videoModel: model(raw, 'MEDIA_PROVIDER_VIDEO_MODEL', DEFAULT_VIDEO_MODEL),
    requestTimeoutMs: int(raw, 'MEDIA_PROVIDER_TIMEOUT_MS', 30_000, 1_000, 120_000),
    pollIntervalMs: int(raw, 'MEDIA_PROVIDER_POLL_INTERVAL_MS', 3_000, 500, 60_000),
    imageDeadlineMs: int(raw, 'MEDIA_PROVIDER_IMAGE_DEADLINE_MS', 180_000, 10_000, 1_800_000),
    videoDeadlineMs: int(raw, 'MEDIA_PROVIDER_VIDEO_DEADLINE_MS', 900_000, 10_000, 3_600_000),
    maxImageBytes: int(raw, 'MEDIA_PROVIDER_MAX_IMAGE_BYTES', MAX_IMAGE_BYTES, 1024, 200 * 1024 * 1024),
    maxVideoBytes: int(raw, 'MEDIA_PROVIDER_MAX_VIDEO_BYTES', MAX_VIDEO_BYTES, 1024, 1024 * 1024 * 1024),
    workerEnabled: bool(raw, 'MEDIA_WORKER_ENABLED', true),
    workerBatchSize: int(raw, 'MEDIA_WORKER_BATCH', 2, 1, 10),
  };
}

export function mediaProviderReadiness(config: MediaProviderConfig): MediaProviderReadiness {
  const missing = config.apiKey ? [] : ['MEDIA_PROVIDER_API_KEY'];
  return {
    ready: missing.length === 0,
    provider: config.provider,
    imageModel: config.imageModel,
    videoModel: config.videoModel,
    missing,
  };
}
