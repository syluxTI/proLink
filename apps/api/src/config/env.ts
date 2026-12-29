const MAX_MATCH_WINDOW_MINUTES = 5;
const DEFAULT_GEOIP_URL = 'https://ipwho.is/{ip}';
const DEFAULT_FX_URL = 'https://open.er-api.com/v6/latest/USD';
const DISABLED = ['off', 'none', 'false', '0'];
const HUB_PASSWORD_MIN_LENGTH = 16;
const STORAGE_DRIVERS = ['disk', 'local', 's3'];
const S3_URL_STYLES = ['virtual-host', 'virtual', 'path'];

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
  throttleTtl: number;
  throttleLimit: number;
  devAuthEnabled: boolean;
  anthropicApiKey?: string;
  safeBrowsingKey?: string;
  claudeModel: string;
  uploadsDir: string;
  publicUrl: string;
  storage: {
    driver: 'local' | 's3';
    signedUrlTtl: number;
    s3: {
      endpoint?: string;
      region: string;
      bucket: string;
      accessKeyId?: string;
      secretAccessKey?: string;
      forcePathStyle: boolean;
      publicBaseUrl?: string;
    };
  };
  ga4: { measurementId?: string; apiSecret?: string; enabled: boolean };
  pix: { key?: string; receiver?: string; bank: string; city: string; postalCode?: string };
  geo: { providerUrl?: string; providerToken?: string; cacheTtlMinutes: number };
  hub: {
    adminEmail?: string;
    adminPassword?: string;
    upstreamUrl?: string;
    upstreamTimeoutMs: number;
    origins: string[];
    sessionTtlHours: number;
    cookieSameSite: 'lax' | 'none' | 'strict';
  };
  fx: { providerUrl?: string; cacheTtlMinutes: number };
  referral: { rewardCents: number; rewardPlan: 'MONTHLY' };
  trafficReachPerBrl: number;
  trafficMediaSharePercent: number;
  trafficMinCampaignCents: number;
  trialDays: number;
  payments: {
    enabled: boolean;
    sender: string;
    pollIntervalSec: number;
    fastPollMs: number;
    fastLookbackMinutes: number;
    minSweepGapMs: number;
    lookbackHours: number;
    matchWindowMinutes: number;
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
  const devAuthEnabled = bool(raw, 'DEV_AUTH_ENABLED', false);
  if (isProd && devAuthEnabled) {
    throw new Error('DEV_AUTH_ENABLED cannot be used in production');
  }
  const googleClientId = rawGoogle && !/your-google/i.test(rawGoogle) ? rawGoogle : undefined;
  if (isProd && !googleClientId) {
    throw new Error('GOOGLE_CLIENT_ID must be configured in production');
  }
  const fxSetting = raw.FX_PROVIDER_URL?.trim() || DEFAULT_FX_URL;
  const fxProviderUrl = DISABLED.includes(fxSetting.toLowerCase()) ? undefined : fxSetting;
  if (fxProviderUrl) {
    let parsedFx: URL;
    try {
      parsedFx = new URL(fxProviderUrl);
    } catch {
      throw new Error('FX_PROVIDER_URL must be a valid URL');
    }
    if (nodeEnv === 'production' && parsedFx.protocol !== 'https:') {
      throw new Error('FX_PROVIDER_URL must use https in production');
    }
  }

  const geoSetting = raw.GEOIP_URL?.trim() || DEFAULT_GEOIP_URL;
  const geoProviderUrl = DISABLED.includes(geoSetting.toLowerCase()) ? undefined : geoSetting;
  if (geoProviderUrl) {
    let parsed: URL;
    try {
      parsed = new URL(geoProviderUrl);
    } catch {
      throw new Error('GEOIP_URL must be a valid URL with an {ip} placeholder');
    }
    if (isProd && parsed.protocol !== 'https:') {
      throw new Error('GEOIP_URL must use https in production');
    }
    if (!geoProviderUrl.includes('{ip}')) {
      throw new Error('GEOIP_URL must contain the {ip} placeholder');
    }
  }
  const hubEmail = raw.HUB_ADMIN_EMAIL?.trim().toLowerCase() || undefined;
  if (hubEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hubEmail)) {
    throw new Error('HUB_ADMIN_EMAIL must be a valid e-mail address');
  }
  const hubPassword = raw.HUB_ADMIN_PASSWORD?.trim() || undefined;
  if (hubPassword && hubPassword.length < HUB_PASSWORD_MIN_LENGTH) {
    throw new Error(`HUB_ADMIN_PASSWORD must have at least ${HUB_PASSWORD_MIN_LENGTH} characters`);
  }
  const hubUpstreamRaw = raw.HUB_UPSTREAM_URL?.trim().replace(/\/+$/, '') || undefined;
  if (hubUpstreamRaw) {
    let parsed: URL;
    try {
      parsed = new URL(hubUpstreamRaw);
    } catch {
      throw new Error('HUB_UPSTREAM_URL must be a valid URL');
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('HUB_UPSTREAM_URL must use http or https');
    }
    if (isProd && parsed.protocol !== 'https:') {
      throw new Error('HUB_UPSTREAM_URL must use https in production');
    }
    if (parsed.search || parsed.hash || parsed.username || parsed.password) {
      throw new Error('HUB_UPSTREAM_URL must not carry credentials, query or fragment');
    }
  }
  const hubOrigins = (raw.HUB_ORIGIN ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  for (const origin of hubOrigins) {
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`HUB_ORIGIN contains an invalid URL: ${origin}`);
    }
    if (isProd && parsed.protocol !== 'https:') {
      throw new Error('HUB_ORIGIN must use https in production');
    }
  }
  const hubSameSite = (raw.HUB_COOKIE_SAMESITE?.trim().toLowerCase() || (cookieSecure ? 'none' : 'lax')) as 'lax' | 'none' | 'strict';
  if (!['lax', 'none', 'strict'].includes(hubSameSite)) {
    throw new Error('HUB_COOKIE_SAMESITE must be lax, none or strict');
  }
  if (hubSameSite === 'none' && !cookieSecure) {
    throw new Error('HUB_COOKIE_SAMESITE=none requires COOKIE_SECURE=true');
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

  const ga4MeasurementId = raw.GA4_MEASUREMENT_ID?.trim() || undefined;
  const ga4ApiSecret = raw.GA4_API_SECRET?.trim() || undefined;

  const s3Bucket = raw.S3_BUCKET?.trim() || '';
  const s3AccessKeyId = raw.S3_ACCESS_KEY_ID?.trim() || undefined;
  const s3SecretAccessKey = raw.S3_SECRET_ACCESS_KEY?.trim() || undefined;
  const s3Endpoint = raw.S3_ENDPOINT?.trim() || undefined;
  const s3PublicBaseUrl = raw.S3_PUBLIC_BASE_URL?.trim().replace(/\/+$/, '') || undefined;
  const s3Configured = Boolean(s3Bucket && s3AccessKeyId && s3SecretAccessKey);
  const requestedDriver = raw.STORAGE_DRIVER?.trim().toLowerCase() || (s3Configured ? 's3' : 'disk');
  if (!STORAGE_DRIVERS.includes(requestedDriver)) {
    throw new Error('STORAGE_DRIVER must be disk or s3');
  }
  const storageDriver = requestedDriver === 's3' ? 's3' : 'local';
  const urlStyle = raw.S3_URL_STYLE?.trim().toLowerCase() || undefined;
  if (urlStyle && !S3_URL_STYLES.includes(urlStyle)) {
    throw new Error('S3_URL_STYLE must be virtual-host or path');
  }
  const forcePathStyle = urlStyle ? urlStyle === 'path' : bool(raw, 'S3_FORCE_PATH_STYLE', true);
  if (storageDriver === 's3') {
    if (!s3Bucket) throw new Error('S3_BUCKET is required when STORAGE_DRIVER=s3');
    if (!s3AccessKeyId || !s3SecretAccessKey) {
      throw new Error('S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are required when STORAGE_DRIVER=s3');
    }
    for (const candidate of [s3Endpoint, s3PublicBaseUrl]) {
      if (!candidate) continue;
      try {
        new URL(candidate);
      } catch {
        throw new Error(`Invalid S3 URL: ${candidate}`);
      }
    }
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
    refreshTokenTtlDays: int(raw, 'REFRESH_TOKEN_TTL_DAYS', 10),
    cookieDomain: raw.COOKIE_DOMAIN?.trim() || undefined,
    cookieSecure,
    googleClientId,
    throttleTtl: int(raw, 'THROTTLE_TTL', 60),
    throttleLimit: int(raw, 'THROTTLE_LIMIT', 120),
    devAuthEnabled,
    anthropicApiKey: raw.ANTHROPIC_API_KEY?.trim() || undefined,
    safeBrowsingKey: raw.GOOGLE_SAFE_BROWSING_KEY?.trim() || undefined,
    claudeModel: str(raw, 'CLAUDE_MODEL', 'claude-opus-5'),
    uploadsDir: str(raw, 'UPLOADS_DIR', './uploads'),
    publicUrl: str(raw, 'PUBLIC_URL', webOrigins[0]).replace(/\/+$/, ''),
    storage: {
      driver: storageDriver as 'local' | 's3',
      signedUrlTtl: int(raw, 'STORAGE_SIGNED_URL_TTL', 300),
      s3: {
        endpoint: s3Endpoint,
        region: str(raw, 'S3_REGION', 'us-east-1'),
        bucket: s3Bucket,
        accessKeyId: s3AccessKeyId,
        secretAccessKey: s3SecretAccessKey,
        forcePathStyle,
        publicBaseUrl: s3PublicBaseUrl,
      },
    },
    ga4: {
      measurementId: ga4MeasurementId,
      apiSecret: ga4ApiSecret,
      enabled: Boolean(ga4MeasurementId && ga4ApiSecret),
    },
    pix: {
      key: raw.PIX_KEY?.trim() || undefined,
      receiver: raw.PIX_RECEIVER_NAME?.trim() || undefined,
      bank: str(raw, 'PIX_BANK', 'Nubank'),
      city: str(raw, 'PIX_CITY', 'SAO PAULO'),
      postalCode: raw.PIX_POSTAL_CODE?.trim() || undefined,
    },
    geo: {
      providerUrl: geoProviderUrl,
      providerToken: raw.GEOIP_TOKEN?.trim() || undefined,
      cacheTtlMinutes: int(raw, 'GEOIP_CACHE_TTL_MINUTES', 720),
    },
    hub: {
      adminEmail: hubEmail,
      adminPassword: hubPassword,
      upstreamUrl: hubUpstreamRaw,
      upstreamTimeoutMs: int(raw, 'HUB_UPSTREAM_TIMEOUT_MS', 10000),
      origins: hubOrigins,
      sessionTtlHours: int(raw, 'HUB_SESSION_TTL_HOURS', 12),
      cookieSameSite: hubSameSite,
    },
    fx: {
      providerUrl: fxProviderUrl,
      cacheTtlMinutes: Math.max(5, int(raw, 'FX_CACHE_TTL_MINUTES', 720)),
    },
    referral: { rewardCents: int(raw, 'REFERRAL_REWARD_CENTS', 2000), rewardPlan: 'MONTHLY' },
    trafficReachPerBrl: int(raw, 'TRAFFIC_REACH_PER_BRL', 150),
    trafficMediaSharePercent: Math.min(100, Math.max(1, int(raw, 'TRAFFIC_MEDIA_SHARE_PERCENT', 50))),
    trafficMinCampaignCents: int(raw, 'TRAFFIC_MIN_CAMPAIGN_CENTS', 2000),
    trialDays: int(raw, 'TRIAL_DAYS', 7),
    payments: {
      enabled: paymentsEnabled,
      sender: str(raw, 'PAYMENTS_SENDER', 'todomundo@nubank.com.br'),
      pollIntervalSec: int(raw, 'PAYMENTS_POLL_INTERVAL_SEC', 120),
      fastPollMs: Math.max(250, int(raw, 'PAYMENTS_FAST_POLL_MS', 1000)),
      fastLookbackMinutes: int(raw, 'PAYMENTS_FAST_LOOKBACK_MIN', 10),
      minSweepGapMs: Math.max(100, int(raw, 'PAYMENTS_MIN_SWEEP_GAP_MS', 350)),
      lookbackHours: int(raw, 'PAYMENTS_LOOKBACK_HOURS', 48),
      matchWindowMinutes: Math.min(MAX_MATCH_WINDOW_MINUTES, int(raw, 'PAYMENTS_MATCH_WINDOW_MINUTES', MAX_MATCH_WINDOW_MINUTES)),
      gmailUser: str(raw, 'GMAIL_USER', 'me'),
      oauthClientId,
      oauthClientSecret,
      refreshToken,
    },
    mail: {
      driver: mailDriver as AppEnv['mail']['driver'],
      from: str(raw, 'MAIL_FROM', 'LoopGate <no-reply@sylux.com.br>'),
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
