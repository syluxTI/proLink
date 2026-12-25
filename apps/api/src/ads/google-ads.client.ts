import { BadRequestException, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ADS_ENV, normalizeCustomerId, type GoogleAdsEnv } from './ads.config.js';
import type { GoogleRpcStatus } from './google-ads.errors.js';
import {
  googleAdsException,
  hasFatalAuthError,
  isRetryable,
  nonJsonBody,
  oauthException,
  partialFailureException,
  retryAfterMs,
  streamChunkException,
  timeoutException,
  transportException,
} from './google-ads.errors.js';
import type {
  AssetGroupAssetOperation,
  AssetGroupOperation,
  AssetGroupSignalOperation,
  AssetOperation,
  CampaignBudgetOperation,
  CampaignConversionGoalOperation,
  CampaignOperation,
  GoogleAdsMutateRequest,
  GoogleAdsMutateResponse,
  GoogleAdsSearchRequest,
  GoogleAdsSearchResponse,
  GoogleAdsSearchStreamChunk,
  GoogleAdsSearchStreamRequest,
  GoogleAdsResponseContentType,
  GoogleOauthRefreshRequest,
  GoogleOauthTokenResponse,
  ListAccessibleCustomersResponse,
} from './google-ads.types.js';

const TOKEN_SKEW_MS = 60_000;
const CUSTOMER_ID = /^\d{10}$/;

export interface MutateOptions {
  partialFailure?: boolean;
  validateOnly?: boolean;
  responseContentType?: GoogleAdsResponseContentType;
}

export interface ClickConversion {
  gclid?: string;
  conversionAction: string;
  conversionDateTime: string;
  conversionValue?: number;
  currencyCode?: string;
  orderId?: string;
}

export interface ClickConversionResult {
  gclid?: string;
  conversionAction?: string;
  conversionDateTime?: string;
  orderId?: string;
}

export interface UploadClickConversionsRequest {
  conversions: ClickConversion[];
  partialFailure: boolean;
  validateOnly: boolean;
  debugEnabled?: boolean;
}

export interface UploadClickConversionsResponse {
  results?: ClickConversionResult[];
  partialFailureError?: GoogleRpcStatus;
  jobId?: string;
}

export interface UploadConversionsOptions {
  partialFailure?: boolean;
  validateOnly?: boolean;
  debugEnabled?: boolean;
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
}

class TransportError extends Error {
  constructor(
    readonly timeout: boolean,
    message: string,
  ) {
    super(message);
    this.name = 'TransportError';
  }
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
        throw new BadRequestException('O customer id do Google Ads precisa ter 10 dígitos.');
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
    const data = await this.request<ListAccessibleCustomersResponse>({
      method: 'GET',
      path: '/customers:listAccessibleCustomers',
      operation: 'listAccessibleCustomers',
      loginCustomerId: null,
    });
    return data.resourceNames ?? [];
  }

  async searchPage<TRow>(
    customerId: string,
    query: string,
    pageToken?: string,
    options: SearchOptions = {},
  ): Promise<GoogleAdsSearchResponse<TRow>> {
    const id = this.resolveCustomerId(customerId);
    const body: GoogleAdsSearchRequest = {
      query,
      pageSize: options.pageSize ?? this.env.searchPageSize,
      ...(pageToken ? { pageToken } : {}),
    };
    return this.request<GoogleAdsSearchResponse<TRow>>({
      method: 'POST',
      path: `/customers/${id}/googleAds:search`,
      operation: 'googleAds:search',
      body,
      loginCustomerId: this.loginFor(options),
    });
  }

  async search<TRow>(customerId: string, query: string, options: SearchOptions = {}): Promise<TRow[]> {
    const maxPages = options.maxPages ?? this.env.maxSearchPages;
    const rows: TRow[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < maxPages; page += 1) {
      const response = await this.searchPage<TRow>(customerId, query, pageToken, options);
      rows.push(...(response.results ?? []));
      pageToken = response.nextPageToken;
      if (!pageToken) return rows;
    }
    this.logger.warn(`googleAds:search stopped after ${maxPages} pages and still had a nextPageToken`);
    return rows;
  }

  async searchStream<TRow>(customerId: string, query: string, options: SearchOptions = {}): Promise<TRow[]> {
    const id = this.resolveCustomerId(customerId);
    const body: GoogleAdsSearchStreamRequest = { query };
    const payload = await this.request<unknown>({
      method: 'POST',
      path: `/customers/${id}/googleAds:searchStream`,
      operation: 'googleAds:searchStream',
      body,
      loginCustomerId: this.loginFor(options),
    });
    return this.streamRows<TRow>(payload, 'googleAds:searchStream');
  }

  mutateCampaignBudgets(customerId: string, operations: CampaignBudgetOperation[], options: MutateOptions = {}): Promise<GoogleAdsMutateResponse> {
    return this.mutate(customerId, 'campaignBudgets', operations, options);
  }

  mutateCampaigns(customerId: string, operations: CampaignOperation[], options: MutateOptions = {}): Promise<GoogleAdsMutateResponse> {
    return this.mutate(customerId, 'campaigns', operations, options);
  }

  mutateAssets(customerId: string, operations: AssetOperation[], options: MutateOptions = {}): Promise<GoogleAdsMutateResponse> {
    return this.mutate(customerId, 'assets', operations, options);
  }

  mutateAssetGroups(customerId: string, operations: AssetGroupOperation[], options: MutateOptions = {}): Promise<GoogleAdsMutateResponse> {
    return this.mutate(customerId, 'assetGroups', operations, options);
  }

  mutateAssetGroupAssets(customerId: string, operations: AssetGroupAssetOperation[], options: MutateOptions = {}): Promise<GoogleAdsMutateResponse> {
    return this.mutate(customerId, 'assetGroupAssets', operations, options);
  }

  mutateAssetGroupSignals(customerId: string, operations: AssetGroupSignalOperation[], options: MutateOptions = {}): Promise<GoogleAdsMutateResponse> {
    return this.mutate(customerId, 'assetGroupSignals', operations, options);
  }

  mutateCampaignConversionGoals(
    customerId: string,
    operations: CampaignConversionGoalOperation[],
    options: MutateOptions = {},
  ): Promise<GoogleAdsMutateResponse> {
    return this.mutate(customerId, 'campaignConversionGoals', operations, options);
  }

  uploadClickConversions(
    customerId: string | null | undefined,
    conversions: ClickConversion[],
    options: UploadConversionsOptions = {},
  ): Promise<UploadClickConversionsResponse> {
    const id = this.resolveCustomerId(customerId);
    const body: UploadClickConversionsRequest = {
      conversions,
      partialFailure: options.partialFailure ?? true,
      validateOnly: options.validateOnly ?? false,
      ...(options.debugEnabled ? { debugEnabled: true } : {}),
    };
    return this.request<UploadClickConversionsResponse>({
      method: 'POST',
      path: `/customers/${id}:uploadClickConversions`,
      operation: 'conversionUploads:uploadClickConversions',
      body,
      loginCustomerId: this.loginCustomerId,
    });
  }

  async mutate<TOperation>(
    customerId: string,
    service: string,
    operations: TOperation[],
    options: MutateOptions = {},
  ): Promise<GoogleAdsMutateResponse> {
    const id = this.resolveCustomerId(customerId);
    const operation = `${service}:mutate`;
    const body: GoogleAdsMutateRequest<TOperation> = {
      operations,
      partialFailure: options.partialFailure ?? false,
      validateOnly: options.validateOnly ?? false,
      ...(options.responseContentType ? { responseContentType: options.responseContentType } : {}),
    };
    const response = await this.request<GoogleAdsMutateResponse>({
      method: 'POST',
      path: `/customers/${id}/${service}:mutate`,
      operation,
      body,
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

  private loginFor(options: SearchOptions): string | null {
    return options.loginCustomerId === undefined ? this.loginCustomerId : options.loginCustomerId;
  }

  private streamRows<TRow>(payload: unknown, operation: string): TRow[] {
    const chunks: unknown[] = Array.isArray(payload) ? payload : [payload];
    const rows: TRow[] = [];
    for (const chunk of chunks) {
      if (chunk === null || typeof chunk !== 'object') continue;
      const typed = chunk as GoogleAdsSearchStreamChunk<TRow>;
      if (typed.error) throw streamChunkException(operation, typed.error);
      if (Array.isArray(typed.results)) rows.push(...typed.results);
    }
    return rows;
  }

  private async refreshAccessToken(): Promise<string> {
    const { oauthClientId, oauthClientSecret, refreshToken } = this.env;
    if (!oauthClientId || !oauthClientSecret || !refreshToken) {
      throw new ServiceUnavailableException(
        'Credenciais OAuth do Google Ads ausentes: configure GOOGLE_ADS_OAUTH_CLIENT_ID, GOOGLE_ADS_OAUTH_CLIENT_SECRET e GOOGLE_ADS_REFRESH_TOKEN.',
      );
    }
    this.cachedToken = null;
    const form: GoogleOauthRefreshRequest = {
      client_id: oauthClientId,
      client_secret: oauthClientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    };
    let response: Response;
    try {
      response = await this.fetchWithTimeout(this.env.tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ ...form }),
      });
    } catch (error) {
      throw this.transportFailure('oauth token', error);
    }
    const payload = await this.readBody(response);
    if (!response.ok) {
      this.logger.error(`Google Ads token refresh failed with ${response.status}`);
      throw oauthException(response.status, payload);
    }
    const data = payload as GoogleOauthTokenResponse;
    if (!data.access_token) {
      throw new ServiceUnavailableException('A resposta do OAuth do Google não trouxe access_token.');
    }
    this.cachedToken = { value: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 };
    return data.access_token;
  }

  private async request<T>(options: RequestOptions): Promise<T> {
    let attempts = 0;
    let authRetried = false;
    for (;;) {
      const token = await this.accessToken();
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      };
      if (options.loginCustomerId) headers['login-customer-id'] = options.loginCustomerId;
      if (options.body !== undefined) headers['Content-Type'] = 'application/json';

      let response: Response;
      try {
        response = await this.fetchWithTimeout(`${this.env.baseUrl}${options.path}`, {
          method: options.method,
          headers,
          ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
        });
      } catch (error) {
        if (error instanceof TransportError && attempts < this.env.maxRetries) {
          attempts += 1;
          this.logger.warn(`${options.operation} failed to reach the Google Ads API (${error.message}), retry ${attempts}/${this.env.maxRetries}`);
          await this.sleep(this.backoffMs(attempts, null));
          continue;
        }
        throw this.transportFailure(options.operation, error);
      }

      const payload = await this.readBody(response);
      if (response.ok) return payload as T;

      if (response.status === 401 && !authRetried && !hasFatalAuthError(payload)) {
        authRetried = true;
        this.cachedToken = null;
        this.logger.warn(`${options.operation} got 401, refreshing the OAuth access token once`);
        continue;
      }

      if (isRetryable(response.status, payload) && attempts < this.env.maxRetries) {
        attempts += 1;
        const wait = this.backoffMs(attempts, retryAfterMs(payload, response.headers));
        this.logger.warn(`${options.operation} responded ${response.status}, retry ${attempts}/${this.env.maxRetries} in ${wait}ms`);
        await this.sleep(wait);
        continue;
      }

      throw googleAdsException(options.operation, response.status, payload);
    }
  }

  private backoffMs(attempt: number, suggested: number | null): number {
    if (suggested !== null) return Math.min(suggested, this.env.retryMaxDelayMs);
    return Math.min(this.env.retryBaseDelayMs * 2 ** (attempt - 1), this.env.retryMaxDelayMs);
  }

  private sleep(ms: number): Promise<void> {
    if (ms <= 0) return Promise.resolve();
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private transportFailure(operation: string, error: unknown): Error {
    if (error instanceof TransportError) {
      return error.timeout ? timeoutException(operation, this.env.requestTimeoutMs) : transportException(operation, error.message);
    }
    return transportException(operation, error instanceof Error ? error.message : String(error));
  }

  private async fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.env.requestTimeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const aborted = timedOut || (error instanceof Error && error.name === 'AbortError');
      throw new TransportError(aborted, message);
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
      return nonJsonBody(response.headers.get('content-type'), text.length);
    }
  }
}
