export interface AppEnv {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  apiPrefix: string;
  webOrigins: string[];
  trustProxy: boolean;
  databaseUrl: string;
  jwtAccessSecret: string;
  jwtAccessTtl: number;
  refreshTokenTtlDays: number;
  cookieDomain?: string;
  cookieSecure: boolean;
  googleClientId?: string;
  appleClientId?: string;
  throttleTtl: number;
  throttleLimit: number;
  devAuthEnabled: boolean;
  anthropicApiKey?: string;
  claudeModel: string;
  uploadsDir: string;
}

function str(raw: NodeJS.ProcessEnv, key: string, fallback?: string): string {
  const value = raw[key]?.trim();
  if (value) return value;
  if (fallback !== undefined) return fallback;
  throw new Error(`Missing required environment variable ${key}`);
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

function bool(raw: NodeJS.ProcessEnv, key: string, fallback: boolean): boolean {
  const value = raw[key]?.trim().toLowerCase();
  if (!value) return fallback;
  return value === 'true' || value === '1';
}

export function validateEnv(raw: NodeJS.ProcessEnv): AppEnv {
  const nodeEnv = str(raw, 'NODE_ENV', 'development');
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('NODE_ENV must be development, test or production');
  }
  const isProd = nodeEnv === 'production';
  const jwtAccessSecret = str(raw, 'JWT_ACCESS_SECRET');
  if (jwtAccessSecret.length < 32) {
    throw new Error('JWT_ACCESS_SECRET must have at least 32 characters');
  }
  if (isProd && /change-me|dev-only/i.test(jwtAccessSecret)) {
    throw new Error('JWT_ACCESS_SECRET still uses a placeholder value');
  }
  const cookieSecure = bool(raw, 'COOKIE_SECURE', isProd);
  const webOrigins = str(raw, 'WEB_ORIGIN', 'http://localhost:4200')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  for (const origin of webOrigins) {
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`WEB_ORIGIN contains an invalid URL: ${origin}`);
    }
    if (isProd && cookieSecure && parsed.protocol !== 'https:') {
      throw new Error('WEB_ORIGIN must use https when COOKIE_SECURE is enabled');
    }
  }
  const rawGoogle = raw.GOOGLE_CLIENT_ID?.trim() || undefined;
  const rawApple = raw.APPLE_CLIENT_ID?.trim() || undefined;
  const devAuthEnabled = bool(raw, 'DEV_AUTH_ENABLED', false);
  if (isProd && devAuthEnabled) {
    throw new Error('DEV_AUTH_ENABLED cannot be used in production');
  }
  const googleClientId = rawGoogle && !/your-google/i.test(rawGoogle) ? rawGoogle : undefined;
  const appleClientId = rawApple && !/com\.example/i.test(rawApple) ? rawApple : undefined;
  if (isProd && !googleClientId && !appleClientId) {
    throw new Error('At least one of GOOGLE_CLIENT_ID or APPLE_CLIENT_ID must be configured in production');
  }
  return {
    nodeEnv: nodeEnv as AppEnv['nodeEnv'],
    port: int(raw, 'PORT', 3000),
    apiPrefix: str(raw, 'API_PREFIX', 'api').replace(/^\/+|\/+$/g, ''),
    webOrigins,
    trustProxy: bool(raw, 'TRUST_PROXY', false),
    databaseUrl: str(raw, 'DATABASE_URL'),
    jwtAccessSecret,
    jwtAccessTtl: int(raw, 'JWT_ACCESS_TTL', 900),
    refreshTokenTtlDays: int(raw, 'REFRESH_TOKEN_TTL_DAYS', 30),
    cookieDomain: raw.COOKIE_DOMAIN?.trim() || undefined,
    cookieSecure,
    googleClientId,
    appleClientId,
    throttleTtl: int(raw, 'THROTTLE_TTL', 60),
    throttleLimit: int(raw, 'THROTTLE_LIMIT', 120),
    devAuthEnabled,
    anthropicApiKey: raw.ANTHROPIC_API_KEY?.trim() || undefined,
    claudeModel: str(raw, 'CLAUDE_MODEL', 'claude-opus-5'),
    uploadsDir: str(raw, 'UPLOADS_DIR', './uploads'),
  };
}
