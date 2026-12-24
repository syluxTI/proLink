export const META_CONFIG = Symbol('META_CONFIG');

export const META_GRAPH_VERSION = 'v27.0';
export const META_GRAPH_MIN_VERSION = 21;
export const META_GRAPH_HOST = 'https://graph.facebook.com';
export const META_GRAPH_VIDEO_HOST = 'https://graph-video.facebook.com';

const NUMERIC_ID = /^\d{8,20}$/;
const ACCOUNT_ID = /^act_\d{8,20}$/;
const GRAPH_VERSION = /^v\d{1,3}\.\d{1,3}$/;
const COUNTRY = /^[A-Z]{2}$/;

export interface MetaConfig {
  graphVersion: string;
  graphUrl: string;
  graphVideoUrl: string;
  appId?: string;
  appSecret?: string;
  systemUserToken?: string;
  capiToken?: string;
  businessId?: string;
  adAccountId?: string;
  pageId?: string;
  instagramUserId?: string;
  pixelId?: string;
  timeoutMs: number;
  maxRetries: number;
  retryBaseDelayMs: number;
  retryMaxDelayMs: number;
  defaultCountries: string[];
}

export interface MetaReadiness {
  ready: boolean;
  graphVersion: string;
  missing: string[];
  appSecretProof: boolean;
  blockedBy?: string;
}

export const META_BLOCKED_MESSAGE =
  'A integração com a Meta ainda não está liberada: falta concluir o App Review e criar o System User que emite o META_SYSTEM_USER_TOKEN.';

function optional(raw: NodeJS.ProcessEnv, key: string, pattern?: RegExp, hint?: string): string | undefined {
  const value = raw[key]?.trim();
  if (!value) return undefined;
  if (pattern && !pattern.test(value)) {
    throw new Error(`Environment variable ${key} must ${hint ?? `match ${pattern.source}`}`);
  }
  return value;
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

export function loadMetaConfig(raw: NodeJS.ProcessEnv = process.env): MetaConfig {
  const graphVersion = optional(raw, 'META_GRAPH_VERSION', GRAPH_VERSION, 'look like v27.0') ?? META_GRAPH_VERSION;
  const major = Number.parseInt(graphVersion.slice(1), 10);
  if (!Number.isFinite(major) || major < META_GRAPH_MIN_VERSION) {
    throw new Error(
      `Environment variable META_GRAPH_VERSION points at v${major}, which is past the Meta Graph API two year deprecation window; use v${META_GRAPH_MIN_VERSION}.0 or newer`,
    );
  }
  const countries = (raw.META_DEFAULT_COUNTRIES?.trim() || 'BR')
    .split(',')
    .map((code) => code.trim().toUpperCase())
    .filter(Boolean);
  for (const code of countries) {
    if (!COUNTRY.test(code)) throw new Error('META_DEFAULT_COUNTRIES must be a comma separated list of ISO 3166-1 alpha-2 codes');
  }

  return {
    graphVersion,
    graphUrl: `${META_GRAPH_HOST}/${graphVersion}`,
    graphVideoUrl: `${META_GRAPH_VIDEO_HOST}/${graphVersion}`,
    appId: optional(raw, 'META_APP_ID', NUMERIC_ID, 'be the numeric app id'),
    appSecret: optional(raw, 'META_APP_SECRET'),
    systemUserToken: optional(raw, 'META_SYSTEM_USER_TOKEN'),
    capiToken: optional(raw, 'META_CAPI_TOKEN'),
    businessId: optional(raw, 'META_BUSINESS_ID', NUMERIC_ID, 'be the numeric business id'),
    adAccountId: optional(raw, 'META_AD_ACCOUNT_ID', ACCOUNT_ID, 'look like act_1234567890'),
    pageId: optional(raw, 'META_PAGE_ID', NUMERIC_ID, 'be the numeric page id'),
    instagramUserId: optional(raw, 'META_IG_USER_ID', NUMERIC_ID, 'be the numeric instagram user id'),
    pixelId: optional(raw, 'META_PIXEL_ID', NUMERIC_ID, 'be the numeric pixel id'),
    timeoutMs: int(raw, 'META_TIMEOUT_MS', 20_000, 1_000, 300_000),
    maxRetries: int(raw, 'META_MAX_RETRIES', 2, 0, 5),
    retryBaseDelayMs: int(raw, 'META_RETRY_BASE_MS', 400, 0, 60_000),
    retryMaxDelayMs: int(raw, 'META_RETRY_MAX_MS', 30_000, 0, 600_000),
    defaultCountries: countries,
  };
}

export function metaReadiness(config: MetaConfig): MetaReadiness {
  const missing: string[] = [];
  if (!config.systemUserToken) missing.push('META_SYSTEM_USER_TOKEN');
  if (!config.adAccountId) missing.push('META_AD_ACCOUNT_ID');
  if (!config.pageId) missing.push('META_PAGE_ID');
  const ready = missing.length === 0;
  return {
    ready,
    graphVersion: config.graphVersion,
    missing,
    appSecretProof: Boolean(config.appSecret && config.systemUserToken),
    ...(ready ? {} : { blockedBy: META_BLOCKED_MESSAGE }),
  };
}
