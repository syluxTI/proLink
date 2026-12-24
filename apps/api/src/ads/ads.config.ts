export const ADS_ENV = Symbol('ADS_ENV');

export const GOOGLE_ADS_API_VERSION = 'v26';
export const GOOGLE_ADS_BASE_URL = `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}`;
export const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';

const CUSTOMER_ID = /^\d{10}$/;

export interface GoogleAdsEnv {
  apiVersion: string;
  baseUrl: string;
  tokenUrl: string;
  customerId: string | null;
  loginCustomerId: string | null;
  oauthClientId: string | null;
  oauthClientSecret: string | null;
  refreshToken: string | null;
  requestTimeoutMs: number;
  searchPageSize: number;
  maxSearchPages: number;
  maxRetries: number;
  retryBaseDelayMs: number;
  retryMaxDelayMs: number;
}

export function normalizeCustomerId(value: string): string {
  return value.replace(/\D/g, '');
}

function customerId(raw: NodeJS.ProcessEnv, key: string): string | null {
  const value = raw[key]?.trim();
  if (!value) return null;
  const normalized = normalizeCustomerId(value);
  if (!CUSTOMER_ID.test(normalized)) {
    throw new Error(`Environment variable ${key} must be a 10 digit Google Ads customer id`);
  }
  return normalized;
}

function secret(raw: NodeJS.ProcessEnv, key: string): string | null {
  return raw[key]?.trim() || null;
}

function int(raw: NodeJS.ProcessEnv, key: string, fallback: number): number {
  const value = raw[key]?.trim();
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Environment variable ${key} must be a positive integer`);
  }
  return parsed;
}

function counter(raw: NodeJS.ProcessEnv, key: string, fallback: number): number {
  const value = raw[key]?.trim();
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`Environment variable ${key} must be zero or a positive integer`);
  }
  return parsed;
}

export function validateGoogleAdsEnv(raw: NodeJS.ProcessEnv): GoogleAdsEnv {
  return {
    apiVersion: GOOGLE_ADS_API_VERSION,
    baseUrl: GOOGLE_ADS_BASE_URL,
    tokenUrl: GOOGLE_OAUTH_TOKEN_URL,
    customerId: customerId(raw, 'GOOGLE_ADS_CUSTOMER_ID'),
    loginCustomerId: customerId(raw, 'GOOGLE_ADS_LOGIN_CUSTOMER_ID'),
    oauthClientId: secret(raw, 'GOOGLE_ADS_OAUTH_CLIENT_ID'),
    oauthClientSecret: secret(raw, 'GOOGLE_ADS_OAUTH_CLIENT_SECRET'),
    refreshToken: secret(raw, 'GOOGLE_ADS_REFRESH_TOKEN'),
    requestTimeoutMs: int(raw, 'GOOGLE_ADS_TIMEOUT_MS', 15_000),
    searchPageSize: Math.min(10_000, int(raw, 'GOOGLE_ADS_PAGE_SIZE', 1_000)),
    maxSearchPages: int(raw, 'GOOGLE_ADS_MAX_PAGES', 20),
    maxRetries: Math.min(5, counter(raw, 'GOOGLE_ADS_MAX_RETRIES', 2)),
    retryBaseDelayMs: counter(raw, 'GOOGLE_ADS_RETRY_BASE_MS', 500),
    retryMaxDelayMs: counter(raw, 'GOOGLE_ADS_RETRY_MAX_MS', 8_000),
  };
}
