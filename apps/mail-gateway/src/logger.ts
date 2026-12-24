import type { LogLevel } from './config.js';

const WEIGHT: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export type LogFields = Record<string, unknown>;

export interface Logger {
  debug(message: string, fields?: LogFields): void;
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
  child(fields: LogFields): Logger;
}

export interface LoggerOptions {
  level: LogLevel;
  secrets?: string[];
  write?: (line: string) => void;
  now?: () => Date;
  service?: string;
}

const SENSITIVE_KEY = /(key|password|secret|token|authorization|credential)/i;

function scrubValue(value: unknown, secrets: string[]): unknown {
  if (typeof value === 'string') {
    let output = value;
    for (const secret of secrets) {
      if (secret && output.includes(secret)) output = output.split(secret).join('[redacted]');
    }
    return output;
  }
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, secrets));
  if (value && typeof value === 'object') return scrub(value as LogFields, secrets);
  return value;
}

function scrub(fields: LogFields, secrets: string[]): LogFields {
  const output: LogFields = {};
  for (const [key, value] of Object.entries(fields)) {
    output[key] = SENSITIVE_KEY.test(key) ? '[redacted]' : scrubValue(value, secrets);
  }
  return output;
}

export function createLogger(options: LoggerOptions): Logger {
  const write = options.write ?? ((line: string) => process.stdout.write(`${line}\n`));
  const now = options.now ?? (() => new Date());
  const secrets = (options.secrets ?? []).filter((secret) => secret.length >= 6);
  const service = options.service ?? 'mail-gateway';
  const threshold = WEIGHT[options.level];

  const build = (bound: LogFields): Logger => {
    const emit = (level: LogLevel, message: string, fields?: LogFields) => {
      if (WEIGHT[level] < threshold) return;
      const payload = {
        ts: now().toISOString(),
        level,
        service,
        msg: message,
        ...scrub({ ...bound, ...(fields ?? {}) }, secrets),
      };
      write(JSON.stringify(payload));
    };
    return {
      debug: (message, fields) => emit('debug', message, fields),
      info: (message, fields) => emit('info', message, fields),
      warn: (message, fields) => emit('warn', message, fields),
      error: (message, fields) => emit('error', message, fields),
      child: (fields) => build({ ...bound, ...fields }),
    };
  };

  return build({});
}
