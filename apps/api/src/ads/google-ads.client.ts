import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ADS_ENV, normalizeCustomerId, type GoogleAdsEnv } from './ads.config.js';
import { googleAdsException, partialFailureException } from './google-ads.errors.js';
import type { GoogleAdsMutateResponse, GoogleAdsSearchResponse } from './google-ads.types.js';

const TOKEN_SKEW_MS = 60_000;
const CUSTOMER_ID = /^\d{10}$/;

export interface MutateOptions {
  partialFailure?: boolean;
  validateOnly?: boolean;
  responseContentType?: 'RESOURCE_NAME_ONLY' | 'MUTABLE_RESOURCE';
}

export interface SearchOptions {
  pageSize?: number;
  maxPages?: number;
  loginCustomerId?: string | null;
}

interface RequestOptions {
  method: 'GET' | 'POST';
  path: string;
  operation: string;
  body?: unknown;
  loginCustomerId?: string | null;
  retried?: boolean;
}

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  token_type?: string;
}

@Injectable()
export class GoogleAdsClient {
  private readonly logger = new Logger(GoogleAdsClient.name);
  private cachedToken: { value: string; expiresAt: number } | null = null;
  private refreshing: Promise<string> | null = null;

  constructor(@Inject(ADS_ENV) private readonly env: GoogleAdsEnv) {}

  get credentialsConfigured(): boolean {
    return Boolean(this.env.oauthClientId && this.env.oauthClientSecret && this.env.refreshToken);
  }

  get operationalAccountConfigured(): boolean {
    return Boolean(this.env.customerId);
  }

  get loginCustomerId(): string | null {
    return this.env.loginCustomerId;
  }

  get apiVersion(): string {
    return this.env.apiVersion;
  }

  resolveCustomerId(candidate?: string | null): string {
    const raw = candidate?.trim();
    if (raw) {
      const normalized = normalizeCustomerId(raw);
      if (!CUSTOMER_ID.test(normalized)) {
        throw new ServiceUnavailableException('O customer id do Google Ads precisa ter 10 dígitos.');
      }
      return normalized;
    }
    if (!this.env.customerId) {
      throw new ServiceUnavailableException(
        'GOOGLE_ADS_CUSTOMER_ID não está configurado: a conta operacional do Google Ads ainda não existe, então nenhuma chamada pode ser feita.',
      );
    }
    return this.env.customerId;
  }

  async listAccessibleCustomerResourceNames(): Promise<string[]> {
    const data = await this.request<{ resourceNames?: string[] }>({
      method: 'GET',
      path: '/customers:listAccessibleCustomers',
      operation: 'listAccessibleCustomers',
      loginCustomerId: null,
    });
    return data.resourceNames ?? [];
  }

  async searchPage<T>(customerId: string, query: string, pageToken?: string, options: SearchOptions = {}): Promise<GoogleAdsSearchResponse<T>> {
    const id = this.resolveCustomerId(customerId);
    return this.request<GoogleAdsSearchResponse<T>>({
      method: 'POST',
      path: `/customers/${id}/googleAds:search`,
      operation: 'googleAds:search',
      body: {
        query,
        pageSize: options.pageSize ?? this.env.searchPageSize,
        ...(pageToken ? { pageToken } : {}),
      },
      loginCustomerId: options.loginCustomerId === undefined ? this.loginCustomerId : options.loginCustomerId,
    });
  }

  async search<T>(customerId: string, query: string, options: SearchOptions = {}): Promise<T[]> {
    const maxPages = options.maxPages ?? this.env.maxSearchPages;
    const rows: T[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < maxPages; page += 1) {
      const response = await this.searchPage<T>(customerId, query, pageToken, options);
      rows.push(...(response.results ?? []));
      pageToken = response.nextPageToken;
      if (!pageToken) return rows;
    }
    this.logger.warn(`googleAds:search stopped after ${maxPages} pages and still had a nextPageToken`);
    return rows;
  }

  async mutate(customerId: string, service: string, operations: unknown[], options: MutateOptions = {}): Promise<GoogleAdsMutateResponse> {
    const id = this.resolveCustomerId(customerId);
    const operation = `${service}:mutate`;
    const response = await this.request<GoogleAdsMutateResponse>({
      method: 'POST',
      path: `/customers/${id}/${service}:mutate`,
      operation,
      body: {
        operations,
        partialFailure: options.partialFailure ?? false,
        validateOnly: options.validateOnly ?? false,
        ...(options.responseContentType ? { responseContentType: options.responseContentType } : {}),
      },
      loginCustomerId: this.loginCustomerId,
    });
    if (response.partialFailureError) {
      throw partialFailureException(operation, response.partialFailureError);
    }
    return response;
  }

  async accessToken(forceRefresh = false): Promise<string> {
    if (!forceRefresh && this.cachedToken && Date.now() < this.cachedToken.expiresAt - TOKEN_SKEW_MS) {
      return this.cachedToken.value;
    }
    if (!this.refreshing) {
      this.refreshing = this.refreshAccessToken().finally(() => {
        this.refreshing = null;
      });
    }
    return this.refreshing;
  }

  private async refreshAccessToken(): Promise<string> {
    const { oauthClientId, oauthClientSecret, refreshToken } = this.env;
    if (!oauthClientId || !oauthClientSecret || !refreshToken) {
      throw new ServiceUnavailableException(
        'Credenciais OAuth do Google Ads ausentes: configure GOOGLE_ADS_OAUTH_CLIENT_ID, GOOGLE_ADS_OAUTH_CLIENT_SECRET e GOOGLE_ADS_REFRESH_TOKEN.',
      );
    }
    this.cachedToken = null;
    const response = await this.fetchWithTimeout(this.env.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        client_id: oauthClientId,
        client_secret: oauthClientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });
    const payload = await this.readBody(response);
    if (!response.ok) {
      this.logger.error(`Google Ads token refresh failed with ${response.status}`);
      throw googleAdsException('oauth token', response.status, payload);
    }
    const data = payload as TokenResponse;
    if (!data.access_token) {
      throw new ServiceUnavailableException('A resposta do OAuth do Google não trouxe access_token.');
    }
    this.cachedToken = { value: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 };
    return data.access_token;
  }

  private async request<T>(options: RequestOptions): Promise<T> {
    const token = await this.accessToken();
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };
    if (options.loginCustomerId) headers['login-customer-id'] = options.loginCustomerId;
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';

    const response = await this.fetchWithTimeout(`${this.env.baseUrl}${options.path}`, {
      method: options.method,
      headers,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });

    if (response.status === 401 && !options.retried) {
      this.cachedToken = null;
      await this.accessToken(true);
      return this.request<T>({ ...options, retried: true });
    }

    const payload = await this.readBody(response);
    if (!response.ok) {
      throw googleAdsException(options.operation, response.status, payload);
    }
    return payload as T;
  }

  private async fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.env.requestTimeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new ServiceUnavailableException(`Não foi possível falar com a Google Ads API: ${message}`);
    } finally {
      clearTimeout(timer);
    }
  }

  private async readBody(response: Response): Promise<unknown> {
    const text = await response.text();
    if (!text) return {};
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }
}
