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
}

const RESEND_URL = 'https://api.resend.com/emails';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  async send(mail: OutgoingMail): Promise<boolean> {
    try {
      switch (this.env.mail.driver) {
        case 'resend':
          return await this.sendWithResend(mail);
        case 'smtp':
          return await this.sendWithSmtp(mail);
        default:
          this.logger.log(`[mail:log] to=${mail.to} subject=${mail.subject}`);
          return true;
      }
    } catch (error) {
      this.logger.error(`Failed to send "${mail.subject}" to ${mail.to}: ${(error as Error).message}`);
      return false;
    }
  }

  private async sendWithResend(mail: OutgoingMail): Promise<boolean> {
    const { resendApiKey, from, replyTo } = this.env.mail;
    if (!resendApiKey) {
      this.logger.warn('MAIL_DRIVER=resend but RESEND_API_KEY is missing');
      return false;
    }
    const response = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [mail.to],
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
    if (!response.ok) {
      this.logger.error(`Resend rejected the message with ${response.status}: ${await response.text()}`);
      return false;
    }
    return true;
  }

  private async sendWithSmtp(mail: OutgoingMail): Promise<boolean> {
    const { smtp, from, replyTo } = this.env.mail;
    if (!smtp.host) {
      this.logger.warn('MAIL_DRIVER=smtp but SMTP_HOST is missing');
      return false;
    }
    this.transporter ??= createTransport(buildSmtpTransportOptions(smtp));
    const target = `${smtp.host}:${smtp.port}`;
    const attempts = SMTP_RETRY_DELAYS_MS.length + 1;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        const info = await this.transporter.sendMail({
          from,
          to: mail.to,
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
          replyTo,
        });
        this.logger.log(`[mail:smtp] ${target} accepted "${mail.subject}" (${info.response ?? 'no response'})`);
        return true;
      } catch (error) {
        const reply = error as { responseCode?: number; response?: string; code?: string };
        const detail = `${reply.responseCode ?? reply.code ?? 'no code'}: ${reply.response ?? (error as Error).message}`;
        const delay = SMTP_RETRY_DELAYS_MS[attempt - 1];
        if (!isRetryableSmtpFailure(reply.responseCode) || delay === undefined) {
          this.logger.error(`SMTP gateway ${target} refused "${mail.subject}" with ${detail}`);
          return false;
        }
        this.logger.warn(`SMTP gateway ${target} deferred "${mail.subject}" with ${detail}, retrying in ${delay}ms`);
        await sleep(delay);
      }
    }
    return false;
  }
}

const SMTP_RETRY_DELAYS_MS = [2000, 10000];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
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
