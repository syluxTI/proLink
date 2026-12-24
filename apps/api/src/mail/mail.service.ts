import { Inject, Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import type { SMTPTransportOptions } from 'nodemailer/lib/smtp-transport';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';

export interface OutgoingMail {
  to: string;
  subject: string;
  html: string;
  text: string;
  reference?: string;
}

export interface MailEnvelope {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  headers?: Record<string, string>;
}

const RESEND_URL = 'https://api.resend.com/emails';
const RESEND_TIMEOUT_MS = 15000;
const RETRY_DELAYS_MS = [2000, 10000];
const REFERENCE_HEADER = 'X-Entity-Ref-ID';

type Attempt = { ok: true; detail: string } | { ok: false; detail: string; retryable: boolean };

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  async send(mail: OutgoingMail): Promise<boolean> {
    const envelope = buildMailEnvelope(mail, this.env.mail);
    try {
      switch (this.env.mail.driver) {
        case 'resend':
          return await this.deliver('resend', envelope, (candidate) => this.attemptResend(candidate));
        case 'smtp':
          return await this.deliver('smtp', envelope, (candidate) => this.attemptSmtp(candidate));
        default:
          this.logger.log(
            `[mail:log] to=${envelope.to} from=${envelope.from} replyTo=${envelope.replyTo ?? '-'} ` +
              `ref=${mail.reference ?? '-'} subject=${envelope.subject}`,
          );
          return true;
      }
    } catch (error) {
      this.logger.error(
        `[mail:${this.env.mail.driver}] unexpected failure delivering "${envelope.subject}" to ${envelope.to} ` +
          `(ref=${mail.reference ?? '-'}): ${(error as Error).message}`,
      );
      return false;
    }
  }

  private async deliver(
    driver: 'resend' | 'smtp',
    envelope: MailEnvelope,
    attempt: (envelope: MailEnvelope) => Promise<Attempt>,
  ): Promise<boolean> {
    const reference = envelope.headers?.[REFERENCE_HEADER] ?? '-';
    const tag = `[mail:${driver}]`;
    const total = RETRY_DELAYS_MS.length + 1;

    for (let index = 1; index <= total; index += 1) {
      const result = await attempt(envelope);
      if (result.ok) {
        this.logger.log(
          `${tag} delivered "${envelope.subject}" to ${envelope.to} (ref=${reference}) on attempt ${index}: ${result.detail}`,
        );
        return true;
      }
      const delay = RETRY_DELAYS_MS[index - 1];
      if (!result.retryable || delay === undefined) {
        this.logger.error(
          `${tag} could not deliver "${envelope.subject}" to ${envelope.to} (ref=${reference}) ` +
            `after ${index} attempt(s): ${result.detail}`,
        );
        return false;
      }
      this.logger.warn(
        `${tag} deferred "${envelope.subject}" to ${envelope.to} (ref=${reference}) on attempt ${index}: ` +
          `${result.detail}, retrying in ${delay}ms`,
      );
      await sleep(delay);
    }
    return false;
  }

  private async attemptResend(envelope: MailEnvelope): Promise<Attempt> {
    const { resendApiKey } = this.env.mail;
    if (!resendApiKey) {
      return { ok: false, detail: 'MAIL_DRIVER=resend but RESEND_API_KEY is missing', retryable: false };
    }

    let response: Response;
    try {
      response = await fetchWithTimeout(
        RESEND_URL,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(buildResendPayload(envelope)),
        },
        RESEND_TIMEOUT_MS,
      );
    } catch (error) {
      return { ok: false, detail: `request failed (${(error as Error).message})`, retryable: true };
    }

    if (response.ok) {
      return { ok: true, detail: `HTTP ${response.status}` };
    }
    const body = await safeBody(response);
    return {
      ok: false,
      detail: `Resend answered HTTP ${response.status}: ${body}`,
      retryable: isRetryableHttpStatus(response.status),
    };
  }

  private async attemptSmtp(envelope: MailEnvelope): Promise<Attempt> {
    const { smtp } = this.env.mail;
    if (!smtp.host) {
      return { ok: false, detail: 'MAIL_DRIVER=smtp but SMTP_HOST is missing', retryable: false };
    }
    this.transporter ??= createTransport(buildSmtpTransportOptions(smtp));
    const target = `${smtp.host}:${smtp.port}`;

    try {
      const info = await this.transporter.sendMail(envelope);
      return { ok: true, detail: `${target} answered ${info.response ?? 'no response'}` };
    } catch (error) {
      const reply = error as { responseCode?: number; response?: string; code?: string };
      const detail =
        `${target} answered ${reply.responseCode ?? reply.code ?? 'no code'}: ` +
        `${reply.response ?? (error as Error).message}`;
      return { ok: false, detail, retryable: isRetryableSmtpFailure(reply.responseCode) };
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function safeBody(response: Response): Promise<string> {
  try {
    const body = await response.text();
    return body.trim().slice(0, 500) || 'empty body';
  } catch {
    return 'unreadable body';
  }
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`timed out after ${timeoutMs}ms`));
  }, timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function buildMailEnvelope(mail: OutgoingMail, config: AppEnv['mail']): MailEnvelope {
  const reference = mail.reference?.trim();
  return {
    from: config.from,
    to: mail.to,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    ...(config.replyTo ? { replyTo: config.replyTo } : {}),
    ...(reference ? { headers: { [REFERENCE_HEADER]: reference } } : {}),
  };
}

export function buildResendPayload(envelope: MailEnvelope): Record<string, unknown> {
  return {
    from: envelope.from,
    to: [envelope.to],
    subject: envelope.subject,
    html: envelope.html,
    text: envelope.text,
    ...(envelope.replyTo ? { reply_to: envelope.replyTo } : {}),
    ...(envelope.headers ? { headers: envelope.headers } : {}),
  };
}

export function isRetryableHttpStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

export function isRetryableSmtpFailure(responseCode: number | undefined): boolean {
  if (responseCode === undefined) return true;
  return responseCode >= 400 && responseCode < 500;
}

export function isInternalSmtpHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  if (!normalized) return false;
  return (
    normalized.endsWith('.railway.internal') ||
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    !normalized.includes('.')
  );
}

export function buildSmtpTransportOptions(smtp: AppEnv['mail']['smtp']): SMTPTransportOptions {
  const host = smtp.host ?? '';
  const internal = isInternalSmtpHost(host);
  return {
    host,
    port: smtp.port,
    secure: smtp.secure,
    auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
    allowInternalNetworkInterfaces: true,
    name: 'api.railway.internal',
    connectionTimeout: 15000,
    greetingTimeout: 10000,
    socketTimeout: 30000,
    dnsTimeout: 10000,
    ...(internal ? { tls: { rejectUnauthorized: false } } : {}),
  };
}
