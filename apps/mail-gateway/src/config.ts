export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface GatewayConfig {
  smtp: {
    host: string;
    port: number;
    hostname: string;
    banner: string;
    maxBytes: number;
    maxClients: number;
    maxRecipients: number;
    socketTimeoutMs: number;
    authUser: string;
    authPassword: string;
    starttls: boolean;
    tlsKeyPem?: string;
    tlsCertPem?: string;
    allowPublicRemotes: boolean;
    allowedSenderDomains: string[];
    allowedSenders: string[];
  };
  brevo: {
    apiUrl: string;
    apiKey: string;
    timeoutMs: number;
    maxAttempts: number;
    baseDelayMs: number;
    maxDelayMs: number;
    defaultTags: string[];
  };
  idempotency: {
    ttlMs: number;
    maxEntries: number;
  };
  rateLimit: {
    windowMs: number;
    maxMessages: number;
    maxConnections: number;
  };
  health: {
    host: string;
    port: number;
  };
  logLevel: LogLevel;
}

export type RawEnv = Record<string, string | undefined>;

function text(env: RawEnv, key: string, fallback?: string): string {
  const value = env[key]?.trim();
  if (value) return value;
  if (fallback !== undefined) return fallback;
  throw new Error(`Missing required environment variable ${key}`);
}

function integer(env: RawEnv, key: string, fallback: number, min = 1): number {
  const value = env[key]?.trim();
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < min) {
    throw new Error(`Environment variable ${key} must be an integer >= ${min}`);
  }
  return parsed;
}

function flag(env: RawEnv, key: string, fallback: boolean): boolean {
  const value = env[key]?.trim().toLowerCase();
  if (!value) return fallback;
  if (['1', 'true', 'yes', 'on'].includes(value)) return true;
  if (['0', 'false', 'no', 'off'].includes(value)) return false;
  throw new Error(`Environment variable ${key} must be a boolean`);
}

function list(env: RawEnv, key: string, fallback: string[] = []): string[] {
  const value = env[key]?.trim();
  if (!value) return fallback;
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function logLevel(env: RawEnv): LogLevel {
  const value = (env.LOG_LEVEL?.trim().toLowerCase() ?? 'info') as LogLevel;
  if (!['debug', 'info', 'warn', 'error'].includes(value)) {
    throw new Error('LOG_LEVEL must be debug, info, warn or error');
  }
  return value;
}

export function loadConfig(env: RawEnv): GatewayConfig {
  const starttls = flag(env, 'SMTP_STARTTLS', false);
  const tlsKeyPem = env.SMTP_TLS_KEY?.trim() || undefined;
  const tlsCertPem = env.SMTP_TLS_CERT?.trim() || undefined;
  if (starttls && (!tlsKeyPem || !tlsCertPem)) {
    throw new Error('SMTP_TLS_KEY and SMTP_TLS_CERT are required when SMTP_STARTTLS=true');
  }

  const maxDelayMs = integer(env, 'BREVO_RETRY_MAX_DELAY_MS', 8000);
  const baseDelayMs = integer(env, 'BREVO_RETRY_BASE_DELAY_MS', 500);
  if (baseDelayMs > maxDelayMs) {
    throw new Error('BREVO_RETRY_BASE_DELAY_MS must not exceed BREVO_RETRY_MAX_DELAY_MS');
  }

  const allowedSenderDomains = list(env, 'ALLOWED_SENDER_DOMAINS').map((item) =>
    item.replace(/^@/, '').toLowerCase(),
  );
  const allowedSenders = list(env, 'ALLOWED_SENDERS').map((item) => item.toLowerCase());
  if (allowedSenderDomains.length === 0 && allowedSenders.length === 0) {
    throw new Error('Set ALLOWED_SENDER_DOMAINS or ALLOWED_SENDERS so the gateway cannot relay for anyone');
  }

  return {
    smtp: {
      host: text(env, 'SMTP_BIND_HOST', '::'),
      port: integer(env, 'SMTP_PORT', 2525),
      hostname: text(env, 'SMTP_HOSTNAME', 'mail-gateway'),
      banner: text(env, 'SMTP_BANNER', 'LoopGate mail gateway'),
      maxBytes: integer(env, 'MAIL_MAX_BYTES', 10 * 1024 * 1024, 1024),
      maxClients: integer(env, 'SMTP_MAX_CLIENTS', 20),
      maxRecipients: integer(env, 'SMTP_MAX_RECIPIENTS', 50),
      socketTimeoutMs: integer(env, 'SMTP_SOCKET_TIMEOUT_MS', 60000, 1000),
      authUser: text(env, 'GATEWAY_SMTP_USER'),
      authPassword: text(env, 'GATEWAY_SMTP_PASSWORD'),
      starttls,
      tlsKeyPem,
      tlsCertPem,
      allowPublicRemotes: flag(env, 'ALLOW_PUBLIC_REMOTES', false),
      allowedSenderDomains,
      allowedSenders,
    },
    brevo: {
      apiUrl: text(env, 'BREVO_API_URL', 'https://api.brevo.com/v3/smtp/email'),
      apiKey: text(env, 'BREVO_API_KEY'),
      timeoutMs: integer(env, 'BREVO_TIMEOUT_MS', 15000, 1000),
      maxAttempts: integer(env, 'BREVO_RETRY_ATTEMPTS', 3),
      baseDelayMs,
      maxDelayMs,
      defaultTags: list(env, 'BREVO_TAGS'),
    },
    idempotency: {
      ttlMs: integer(env, 'IDEMPOTENCY_TTL_MS', 600000, 1000),
      maxEntries: integer(env, 'IDEMPOTENCY_MAX_ENTRIES', 5000),
    },
    rateLimit: {
      windowMs: integer(env, 'RATE_LIMIT_WINDOW_MS', 60000, 1000),
      maxMessages: integer(env, 'RATE_LIMIT_MAX_MESSAGES', 120),
      maxConnections: integer(env, 'RATE_LIMIT_MAX_CONNECTIONS', 240),
    },
    health: {
      host: text(env, 'HEALTH_BIND_HOST', '::'),
      port: integer(env, 'HEALTH_PORT', integer(env, 'PORT', 8080)),
    },
    logLevel: logLevel(env),
  };
}
