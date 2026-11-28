import { Inject, Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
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
    this.transporter ??= createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
    });
    await this.transporter.sendMail({
      from,
      to: mail.to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      replyTo,
    });
    return true;
  }
}
