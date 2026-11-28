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
  publicUrl: string;
  pix: { key?: string; receiver?: string; bank: string; city: string; postalCode?: string };
  annualTrafficBudgetCents: number;
  trialDays: number;
  payments: {
    enabled: boolean;
    sender: string;
    pollIntervalSec: number;
    lookbackHours: number;
    matchWindowMinutes: number;
    minNameScore: number;
    requireName: boolean;
    gmailUser: string;
    oauthClientId?: string;
    oauthClientSecret?: string;
    refreshToken?: string;
  };
  mail: {
    driver: 'resend' | 'smtp' | 'log';
    from: string;
    replyTo?: string;
    resendApiKey?: string;
    smtp: { host?: string; port: number; secure: boolean; user?: string; pass?: string };
  };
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

function float(raw: NodeJS.ProcessEnv, key: string, fallback: number): number {
  const value = raw[key]?.trim();
  if (!value) return fallback;
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`Environment variable ${key} must be a non-negative number`);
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
  const mailDriver = str(raw, 'MAIL_DRIVER', 'log').toLowerCase();
  if (!['resend', 'smtp', 'log'].includes(mailDriver)) {
    throw new Error('MAIL_DRIVER must be resend, smtp or log');
  }
  const refreshToken = raw.GMAIL_REFRESH_TOKEN?.trim() || undefined;
  const oauthClientId = raw.GOOGLE_OAUTH_CLIENT_ID?.trim() || googleClientId;
  const oauthClientSecret = raw.GOOGLE_OAUTH_CLIENT_SECRET?.trim() || undefined;
  const paymentsEnabled =
    bool(raw, 'PAYMENTS_ENABLED', true) && Boolean(refreshToken && oauthClientId && oauthClientSecret);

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
    publicUrl: str(raw, 'PUBLIC_URL', webOrigins[0]).replace(/\/+$/, ''),
    pix: {
      key: raw.PIX_KEY?.trim() || undefined,
      receiver: raw.PIX_RECEIVER_NAME?.trim() || undefined,
      bank: str(raw, 'PIX_BANK', 'Nubank'),
      city: str(raw, 'PIX_CITY', 'SAO PAULO'),
      postalCode: raw.PIX_POSTAL_CODE?.trim() || undefined,
    },
    annualTrafficBudgetCents: int(raw, 'ANNUAL_TRAFFIC_BUDGET_CENTS', 30000),
    trialDays: int(raw, 'TRIAL_DAYS', 30),
    payments: {
      enabled: paymentsEnabled,
      sender: str(raw, 'PAYMENTS_SENDER', 'todomundo@nubank.com.br'),
      pollIntervalSec: int(raw, 'PAYMENTS_POLL_INTERVAL_SEC', 120),
      lookbackHours: int(raw, 'PAYMENTS_LOOKBACK_HOURS', 48),
      matchWindowMinutes: int(raw, 'PAYMENTS_MATCH_WINDOW_MINUTES', 120),
      minNameScore: float(raw, 'PAYMENTS_MIN_NAME_SCORE', 0.72),
      requireName: bool(raw, 'PAYMENTS_REQUIRE_NAME', false),
      gmailUser: str(raw, 'GMAIL_USER', 'me'),
      oauthClientId,
      oauthClientSecret,
      refreshToken,
    },
    mail: {
      driver: mailDriver as AppEnv['mail']['driver'],
      from: str(raw, 'MAIL_FROM', 'Sylux <nao-responda@sylux.com.br>'),
      replyTo: raw.MAIL_REPLY_TO?.trim() || undefined,
      resendApiKey: raw.RESEND_API_KEY?.trim() || undefined,
      smtp: {
        host: raw.SMTP_HOST?.trim() || undefined,
        port: int(raw, 'SMTP_PORT', 465),
        secure: bool(raw, 'SMTP_SECURE', true),
        user: raw.SMTP_USER?.trim() || undefined,
        pass: raw.SMTP_PASS || undefined,
      },
    },
  };
}
