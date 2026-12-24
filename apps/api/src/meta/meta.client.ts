import { Inject, Injectable, Logger } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { openAsBlob } from 'node:fs';
import { basename } from 'node:path';
import { META_CONFIG, metaReadiness, type MetaConfig, type MetaReadiness } from './meta.config.js';
import {
  MetaNotConfiguredException,
  graphErrorOf,
  isTransientGraphError,
  parseRateLimitUsage,
  redactSecrets,
  toMetaException,
  toTransportException,
} from './meta.errors.js';
import type { MetaRateLimitUsage } from './meta.types.js';

export type GraphParams = Record<string, unknown>;

export interface GraphRequestOptions {
  timeoutMs?: number;
  retryable?: boolean;
  video?: boolean;
}

export interface GraphFile {
  field: string;
  filePath?: string;
  buffer?: Buffer;
  fileName?: string;
  contentType?: string;
}

const THROTTLED_ERROR = {
  message: 'Limite de requisições da Meta ainda ativo para essa conta de anúncios; a chamada foi bloqueada localmente.',
  type: 'LoopGateRateLimit',
  code: 613,
};

function encodeValue(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') return value.length > 0 ? value : null;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

function toSearchParams(params: GraphParams): URLSearchParams {
  const search = new URLSearchParams();
  for (const [key, raw] of Object.entries(params)) {
    const value = encodeValue(raw);
    if (value !== null) search.set(key, value);
  }
  return search;
}

function sleep(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}

@Injectable()
export class MetaGraphClient {
  private readonly logger = new Logger(MetaGraphClient.name);
  private usage: MetaRateLimitUsage | null = null;
  private cooldownUntil = 0;

  constructor(@Inject(META_CONFIG) private readonly config: MetaConfig) {}

  get readiness(): MetaReadiness {
    return metaReadiness(this.config);
  }

  get ready(): boolean {
    return this.readiness.ready;
  }

  get graphVersion(): string {
    return this.config.graphVersion;
  }

  get rateLimit(): MetaRateLimitUsage | null {
    return this.usage;
  }

  get throttled(): boolean {
    return Date.now() < this.cooldownUntil;
  }

  get throttledForMs(): number {
    return Math.max(0, this.cooldownUntil - Date.now());
  }

  get pageId(): string {
    const value = this.config.pageId;
    if (!value) throw new MetaNotConfiguredException(['META_PAGE_ID']);
    return value;
  }

  get instagramUserId(): string | undefined {
    return this.config.instagramUserId;
  }

  get pixelId(): string | undefined {
    return this.config.pixelId;
  }

  get businessId(): string | undefined {
    return this.config.businessId;
  }

  get defaultCountries(): string[] {
    return this.config.defaultCountries;
  }

  get adAccountId(): string {
    const value = this.config.adAccountId;
    if (!value) throw new MetaNotConfiguredException(['META_AD_ACCOUNT_ID']);
    return value;
  }

  accountPath(edge: string): string {
    return `${this.adAccountId}/${edge}`;
  }

  assertReady(): void {
    const readiness = this.readiness;
    if (!readiness.ready) throw new MetaNotConfiguredException(readiness.missing);
  }

  appSecretProof(): string | undefined {
    const { appSecret, systemUserToken } = this.config;
    if (!appSecret || !systemUserToken) return undefined;
    return createHmac('sha256', appSecret).update(systemUserToken).digest('hex');
  }

  get<T>(path: string, params: GraphParams = {}, options: GraphRequestOptions = {}): Promise<T> {
    return this.request<T>('GET', path, params, { retryable: true, ...options });
  }

  post<T>(path: string, params: GraphParams = {}, options: GraphRequestOptions = {}): Promise<T> {
    return this.request<T>('POST', path, params, { retryable: false, ...options });
  }

  delete<T>(path: string, params: GraphParams = {}, options: GraphRequestOptions = {}): Promise<T> {
    return this.request<T>('DELETE', path, params, { retryable: false, ...options });
  }

  async upload<T>(path: string, params: GraphParams, file: GraphFile, options: GraphRequestOptions = {}): Promise<T> {
    this.assertReady();
    const form = new FormData();
    for (const [key, raw] of Object.entries(this.withProof(params))) {
      const value = encodeValue(raw);
      if (value !== null) form.append(key, value);
    }
    if (file.filePath) {
      const blob = await openAsBlob(file.filePath, file.contentType ? { type: file.contentType } : {});
      form.append(file.field, blob, file.fileName ?? basename(file.filePath));
    } else if (file.buffer) {
      const blob = new Blob([new Uint8Array(file.buffer)], file.contentType ? { type: file.contentType } : {});
      form.append(file.field, blob, file.fileName ?? 'upload.mp4');
    }
    return this.send<T>('POST', path, form, undefined, { video: true, timeoutMs: this.config.timeoutMs * 10, ...options });
  }

  private async request<T>(method: 'GET' | 'POST' | 'DELETE', path: string, params: GraphParams, options: GraphRequestOptions): Promise<T> {
    this.assertReady();
    const search = toSearchParams(this.withProof(params));
    if (method === 'GET') return this.send<T>(method, path, undefined, search, options);
    return this.send<T>(method, path, search, undefined, options);
  }

  private withProof(params: GraphParams): GraphParams {
    const proof = this.appSecretProof();
    return proof ? { ...params, appsecret_proof: proof } : params;
  }

  private backoffMs(attempt: number): number {
    const exponential = this.config.retryBaseDelayMs * 2 ** (attempt - 1);
    return Math.min(exponential, this.config.retryMaxDelayMs);
  }

  private noteUsage(headers: Headers): MetaRateLimitUsage {
    const usage = parseRateLimitUsage(headers);
    this.usage = usage;
    if (usage.retryAfterMs && usage.retryAfterMs > 0) {
      this.cooldownUntil = Math.max(this.cooldownUntil, Date.now() + usage.retryAfterMs);
    }
    if (usage.throttled) {
      this.logger.warn(
        `Meta rate limit close to the ceiling: account ${usage.adAccount?.utilizationPct ?? '?'}% util, retry after ${usage.retryAfterMs ?? 0}ms`,
      );
    }
    return usage;
  }

  private async send<T>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body: BodyInit | undefined,
    search: URLSearchParams | undefined,
    options: GraphRequestOptions,
  ): Promise<T> {
    const base = options.video ? this.config.graphVideoUrl : this.config.graphUrl;
    const query = search && [...search.keys()].length > 0 ? `?${search.toString()}` : '';
    const url = `${base}/${path.replace(/^\/+/, '')}${query}`;
    const endpoint = `${method} /${this.config.graphVersion}/${path.replace(/^\/+/, '')}`;
    const attempts = options.retryable ? this.config.maxRetries + 1 : 1;

    if (this.throttled) {
      throw toMetaException(
        429,
        { ...THROTTLED_ERROR, message: `${THROTTLED_ERROR.message} Faltam ${this.throttledForMs}ms para a Meta liberar.` },
        endpoint,
        this.usage ?? undefined,
      );
    }

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? this.config.timeoutMs);
      try {
        const response = await fetch(url, {
          method,
          ...(body === undefined ? {} : { body }),
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${this.token()}`,
            Accept: 'application/json',
            ...(body instanceof URLSearchParams ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
          },
        });
        const usage = this.noteUsage(response.headers);
        const text = await response.text();
        const payload = this.parse(text);
        const error = graphErrorOf(payload);
        if (response.ok && !error) return payload as T;
        const waitMs = usage.retryAfterMs ?? this.backoffMs(attempt);
        const waitable = waitMs <= this.config.retryMaxDelayMs;
        if (error && attempt < attempts && waitable && isTransientGraphError(response.status, error)) {
          this.logger.warn(
            redactSecrets(`${endpoint} failed with code ${error.code ?? '?'}, retrying in ${waitMs}ms (${attempt}/${attempts - 1})`),
          );
          await sleep(waitMs);
          continue;
        }
        if (error) throw toMetaException(response.status, error, endpoint, usage);
        if (attempt < attempts && response.status >= 500) {
          await sleep(this.backoffMs(attempt));
          continue;
        }
        throw toMetaException(response.status, { message: redactSecrets(text.slice(0, 500)) || `HTTP ${response.status}` }, endpoint, usage);
      } catch (caught) {
        if (caught instanceof Error && (caught.name === 'AbortError' || caught.name === 'TimeoutError')) {
          if (attempt < attempts) {
            await sleep(this.backoffMs(attempt));
            continue;
          }
          throw toTransportException(endpoint, 'a requisição estourou o tempo limite');
        }
        if (caught instanceof TypeError) {
          if (attempt < attempts) {
            await sleep(this.backoffMs(attempt));
            continue;
          }
          throw toTransportException(endpoint, caught.message);
        }
        throw caught;
      } finally {
        clearTimeout(timer);
      }
    }
    throw toTransportException(endpoint, 'todas as tentativas falharam');
  }

  private parse(text: string): unknown {
    if (!text) return {};
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return {
        error: {
          message: `resposta não-JSON da Graph API: ${redactSecrets(text.slice(0, 300))}`,
          type: 'LoopGateNonJsonResponse',
        },
      };
    }
  }

  private token(): string {
    const token = this.config.systemUserToken;
    if (!token) throw new MetaNotConfiguredException(['META_SYSTEM_USER_TOKEN']);
    return token;
  }
}
