export const PUBLISH_CONFIG = Symbol('PUBLISH_CONFIG');

export const YOUTUBE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const YOUTUBE_UPLOAD_URL = 'https://www.googleapis.com/upload/youtube/v3/videos';
export const YOUTUBE_UPLOAD_SCOPE = 'https://www.googleapis.com/auth/youtube.upload';
export const YOUTUBE_PRIVACY_STATUS = 'unlisted';
export const YOUTUBE_DEFAULT_LANGUAGE = 'pt-BR';
export const YOUTUBE_CATEGORY_ID = '22';
export const YOUTUBE_CONTENT_TYPE = 'video/mp4';
export const CHUNK_UNIT_BYTES = 256 * 1024;
export const DEFAULT_CHUNK_BYTES = 32 * CHUNK_UNIT_BYTES;
export const MAX_TITLE_CHARS = 100;
export const MAX_DESCRIPTION_CHARS = 5000;

const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;

export const YOUTUBE_BLOCKED_MESSAGE =
  'O upload para o YouTube não está configurado: é preciso YOUTUBE_REFRESH_TOKEN com escopo youtube.upload e o par client id/secret do mesmo projeto OAuth que emitiu esse refresh token.';

export interface YouTubePublishConfig {
  clientId?: string;
  clientSecret?: string;
  refreshToken?: string;
  channelId?: string;
  categoryId: string;
  chunkBytes: number;
  maxAttempts: number;
  timeoutMs: number;
  uploadTimeoutMs: number;
}

export interface MetaPublishConfig {
  pollIntervalMs: number;
  pollMaxIntervalMs: number;
  pollBudgetMs: number;
}

export interface PublishConfig {
  youtube: YouTubePublishConfig;
  meta: MetaPublishConfig;
}

export interface PublishReadiness {
  ready: boolean;
  missing: string[];
  channelId?: string;
  blockedBy?: string;
}

function optional(raw: NodeJS.ProcessEnv, keys: string[], pattern?: RegExp, hint?: string): string | undefined {
  for (const key of keys) {
    const value = raw[key]?.trim();
    if (!value) continue;
    if (pattern && !pattern.test(value)) {
      throw new Error(`Environment variable ${key} must ${hint ?? `match ${pattern.source}`}`);
    }
    return value;
  }
  return undefined;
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

export function normalizeChunkBytes(bytes: number): number {
  const units = Math.floor(bytes / CHUNK_UNIT_BYTES);
  return Math.max(1, units) * CHUNK_UNIT_BYTES;
}

export function loadPublishConfig(raw: NodeJS.ProcessEnv = process.env): PublishConfig {
  const timeoutMs = int(raw, 'YOUTUBE_TIMEOUT_MS', 30_000, 1_000, 300_000);
  return {
    youtube: {
      clientId: optional(raw, ['YOUTUBE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_ADS_OAUTH_CLIENT_ID']),
      clientSecret: optional(raw, [
        'YOUTUBE_OAUTH_CLIENT_SECRET',
        'GOOGLE_OAUTH_CLIENT_SECRET',
        'GOOGLE_ADS_OAUTH_CLIENT_SECRET',
      ]),
      refreshToken: optional(raw, ['YOUTUBE_REFRESH_TOKEN']),
      channelId: optional(raw, ['YOUTUBE_CHANNEL_ID'], CHANNEL_ID, 'look like UCxxxxxxxxxxxxxxxxxxxxxx'),
      categoryId: optional(raw, ['YOUTUBE_CATEGORY_ID'], /^\d{1,3}$/, 'be a numeric category id') ?? YOUTUBE_CATEGORY_ID,
      chunkBytes: normalizeChunkBytes(
        int(raw, 'YOUTUBE_CHUNK_BYTES', DEFAULT_CHUNK_BYTES, CHUNK_UNIT_BYTES, 256 * 1024 * 1024),
      ),
      maxAttempts: int(raw, 'YOUTUBE_MAX_ATTEMPTS', 5, 1, 10),
      timeoutMs,
      uploadTimeoutMs: int(raw, 'YOUTUBE_UPLOAD_TIMEOUT_MS', timeoutMs * 10, 10_000, 1_800_000),
    },
    meta: {
      pollIntervalMs: int(raw, 'META_VIDEO_POLL_MS', 5_000, 500, 120_000),
      pollMaxIntervalMs: int(raw, 'META_VIDEO_POLL_MAX_MS', 60_000, 1_000, 300_000),
      pollBudgetMs: int(raw, 'META_VIDEO_POLL_BUDGET_MS', 600_000, 10_000, 3_600_000),
    },
  };
}

export function youtubeReadiness(config: YouTubePublishConfig): PublishReadiness {
  const missing: string[] = [];
  if (!config.refreshToken) missing.push('YOUTUBE_REFRESH_TOKEN');
  if (!config.clientId) missing.push('GOOGLE_OAUTH_CLIENT_ID');
  if (!config.clientSecret) missing.push('GOOGLE_OAUTH_CLIENT_SECRET');
  const ready = missing.length === 0;
  return {
    ready,
    missing,
    ...(config.channelId ? { channelId: config.channelId } : {}),
    ...(ready ? {} : { blockedBy: YOUTUBE_BLOCKED_MESSAGE }),
  };
}
