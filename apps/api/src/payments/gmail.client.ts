import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GMAIL_URL = 'https://gmail.googleapis.com/gmail/v1';
const TOKEN_SKEW_MS = 60_000;

interface GmailHeader {
  name: string;
  value: string;
}

interface GmailPart {
  mimeType?: string;
  body?: { data?: string; size?: number };
  parts?: GmailPart[];
  headers?: GmailHeader[];
}

interface GmailMessage {
  id: string;
  threadId?: string;
  internalDate?: string;
  snippet?: string;
  payload?: GmailPart;
}

export interface MailMessage {
  id: string;
  threadId: string | null;
  receivedAt: Date;
  subject: string;
  from: string;
  body: string;
}

function decodeBase64Url(data: string): string {
  return Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

function collectBody(part: GmailPart | undefined, wanted: string): string | null {
  if (!part) return null;
  if (part.mimeType === wanted && part.body?.data) return decodeBase64Url(part.body.data);
  for (const child of part.parts ?? []) {
    const found = collectBody(child, wanted);
    if (found) return found;
  }
  return null;
}

function header(message: GmailMessage, name: string): string {
  const found = message.payload?.headers?.find((h) => h.name.toLowerCase() === name.toLowerCase());
  return found?.value ?? '';
}

@Injectable()
export class GmailClient {
  private readonly logger = new Logger(GmailClient.name);
  private accessToken: string | null = null;
  private expiresAt = 0;

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  get enabled(): boolean {
    return this.env.payments.enabled;
  }

  async listSince(sender: string, since: Date, limit = 25): Promise<string[]> {
    const after = Math.floor(since.getTime() / 1000);
    const query = `from:${sender} after:${after}`;
    const url = `${GMAIL_URL}/users/${encodeURIComponent(this.env.payments.gmailUser)}/messages?q=${encodeURIComponent(query)}&maxResults=${limit}`;
    const data = await this.request<{ messages?: { id: string }[] }>(url);
    return (data.messages ?? []).map((m) => m.id);
  }

  async fetchMessage(id: string): Promise<MailMessage> {
    const url = `${GMAIL_URL}/users/${encodeURIComponent(this.env.payments.gmailUser)}/messages/${encodeURIComponent(id)}?format=full`;
    const message = await this.request<GmailMessage>(url);
    const html = collectBody(message.payload, 'text/html');
    const plain = collectBody(message.payload, 'text/plain');
    return {
      id: message.id,
      threadId: message.threadId ?? null,
      receivedAt: message.internalDate ? new Date(Number(message.internalDate)) : new Date(),
      subject: header(message, 'Subject'),
      from: header(message, 'From'),
      body: html ?? plain ?? message.snippet ?? '',
    };
  }

  private async request<T>(url: string): Promise<T> {
    const token = await this.token();
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (response.status === 401) {
      this.accessToken = null;
      throw new ServiceUnavailableException('Gmail rejected the stored credentials');
    }
    if (!response.ok) {
      throw new ServiceUnavailableException(`Gmail request failed with ${response.status}`);
    }
    return (await response.json()) as T;
  }

  private async token(): Promise<string> {
    const { oauthClientId, oauthClientSecret, refreshToken } = this.env.payments;
    if (!oauthClientId || !oauthClientSecret || !refreshToken) {
      throw new ServiceUnavailableException('Gmail credentials are not configured');
    }
    if (this.accessToken && Date.now() < this.expiresAt - TOKEN_SKEW_MS) {
      return this.accessToken;
    }
    const response = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: oauthClientId,
        client_secret: oauthClientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });
    if (!response.ok) {
      this.logger.error(`Gmail token refresh failed with ${response.status}`);
      throw new ServiceUnavailableException('Could not refresh the Gmail access token');
    }
    const data = (await response.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) {
      throw new ServiceUnavailableException('Gmail token response had no access_token');
    }
    this.accessToken = data.access_token;
    this.expiresAt = Date.now() + (data.expires_in ?? 3600) * 1000;
    return this.accessToken;
  }
}
