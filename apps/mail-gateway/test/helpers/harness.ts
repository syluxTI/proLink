import type { AddressInfo } from 'node:net';
import { BrevoClient } from '../../src/brevo-client.js';
import { loadConfig, type RawEnv } from '../../src/config.js';
import { DeliveryService } from '../../src/delivery.js';
import { createHealthServer } from '../../src/health.js';
import { IdempotencyStore } from '../../src/idempotency.js';
import { createLogger } from '../../src/logger.js';
import { createSmtpServer } from '../../src/smtp.js';

export const GATEWAY_USER = 'loopgate';
export const GATEWAY_PASSWORD = 'a-very-long-gateway-password';
export const BREVO_KEY = 'xkeysib-placeholder-key-for-tests';

export const BASE_ENV: RawEnv = {
  SMTP_BIND_HOST: '127.0.0.1',
  SMTP_PORT: '2525',
  GATEWAY_SMTP_USER: GATEWAY_USER,
  GATEWAY_SMTP_PASSWORD: GATEWAY_PASSWORD,
  ALLOWED_SENDER_DOMAINS: 'sylux.com.br',
  BREVO_API_KEY: BREVO_KEY,
  BREVO_API_URL: 'https://api.brevo.com/v3/smtp/email',
  HEALTH_BIND_HOST: '127.0.0.1',
  HEALTH_PORT: '8080',
  LOG_LEVEL: 'debug',
};

export interface FetchCall {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

export type Responder = () => Response | Promise<Response>;

export interface Harness {
  port: number;
  healthPort: number;
  calls: FetchCall[];
  logs: Array<Record<string, unknown>>;
  sleeps: number[];
  stats: () => ReturnType<DeliveryService['snapshot']>;
  stop: () => Promise<void>;
}

export function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

export async function startHarness(
  options: {
    env?: RawEnv;
    responders?: Responder[];
    fallback?: Responder;
  } = {},
): Promise<Harness> {
  const config = loadConfig({ ...BASE_ENV, ...(options.env ?? {}) });
  const logs: Array<Record<string, unknown>> = [];
  const logger = createLogger({
    level: config.logLevel,
    secrets: [config.brevo.apiKey, config.smtp.authPassword],
    write: (line) => logs.push(JSON.parse(line) as Record<string, unknown>),
  });

  const calls: FetchCall[] = [];
  const sleeps: number[] = [];
  const queue = [...(options.responders ?? [])];
  const fallback: Responder = options.fallback ?? (() => jsonResponse(201, { messageId: '<default@brevo>' }));

  const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
    const headers = { ...((init?.headers ?? {}) as Record<string, string>) };
    calls.push({
      url: String(input),
      headers,
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    });
    const responder = queue.shift() ?? fallback;
    return responder();
  }) as unknown as typeof fetch;

  const client = new BrevoClient(config.brevo, {
    logger,
    fetchImpl,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    random: () => 0.5,
  });

  const idempotency = new IdempotencyStore(config.idempotency);
  const delivery = new DeliveryService(config, { logger, client, idempotency });
  let listening = false;
  const smtp = createSmtpServer(config, { logger, delivery });
  const health = createHealthServer(config, { logger, delivery, state: { smtpListening: () => listening } });

  await new Promise<void>((resolve) => {
    smtp.listen(0, '127.0.0.1', () => {
      listening = true;
      resolve();
    });
  });
  await new Promise<void>((resolve) => {
    health.listen(0, '127.0.0.1', () => resolve());
  });

  const smtpAddress = smtp.server.address() as AddressInfo;
  const healthAddress = health.address() as AddressInfo;

  return {
    port: smtpAddress.port,
    healthPort: healthAddress.port,
    calls,
    logs,
    sleeps,
    stats: () => delivery.snapshot(),
    stop: async () => {
      listening = false;
      await new Promise<void>((resolve) => {
        health.close(() => resolve());
      });
      await new Promise<void>((resolve) => {
        smtp.close(() => resolve());
      });
    },
  };
}

export function buildMessage(
  options: {
    from?: string;
    to?: string;
    cc?: string;
    subject?: string;
    messageId?: string;
    body?: string;
    extraHeaders?: string[];
  } = {},
): string {
  const headers = [
    `From: ${options.from ?? '"Sylux" <no-reply@sylux.com.br>'}`,
    `To: ${options.to ?? 'Destino <destino@example.com>'}`,
    ...(options.cc ? [`Cc: ${options.cc}`] : []),
    `Subject: ${options.subject ?? 'Bem-vindo'}`,
    `Message-ID: ${options.messageId ?? '<fixed-id@sylux.com.br>'}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    ...(options.extraHeaders ?? []),
  ];
  return `${headers.join('\r\n')}\r\n\r\n${options.body ?? 'Ola, bem-vindo ao LoopGate.'}`;
}
