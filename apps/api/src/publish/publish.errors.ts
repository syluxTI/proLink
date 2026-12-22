import { HttpException, HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import { YOUTUBE_BLOCKED_MESSAGE } from './publish.config.js';

export type PublishPlatform = 'youtube' | 'meta';

export interface PublishErrorDetails {
  platform: PublishPlatform;
  retryable: boolean;
  reason?: string;
  providerStatus?: number;
  endpoint?: string;
}

export interface GoogleApiError {
  code?: number;
  message?: string;
  status?: string;
  errors?: { reason?: string; message?: string; domain?: string }[];
}

export interface GoogleApiEnvelope {
  error?: GoogleApiError | string;
  error_description?: string;
}

const QUOTA_REASONS = new Set(['quotaExceeded', 'dailyLimitExceeded', 'uploadLimitExceeded', 'numberOfUploadsExceeded']);
const RATE_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded', 'backendError', 'internalError']);
const CREDENTIAL_REASONS = new Set([
  'authError',
  'invalid_grant',
  'invalid_client',
  'unauthorized_client',
  'youtubeSignupRequired',
  'forbidden',
  'insufficientPermissions',
]);

export class PublishException extends HttpException {
  readonly details: PublishErrorDetails;

  constructor(status: HttpStatus, message: string, details: PublishErrorDetails) {
    super({ message, ...details }, status);
    this.details = details;
  }

  get retryable(): boolean {
    return this.details.retryable;
  }
}

export class YouTubeNotConfiguredException extends ServiceUnavailableException {
  readonly details: PublishErrorDetails = { platform: 'youtube', retryable: false, reason: 'notConfigured' };

  constructor(missing: string[] = []) {
    super({ message: YOUTUBE_BLOCKED_MESSAGE, missing, platform: 'youtube', retryable: false });
  }
}

export function googleErrorOf(payload: unknown): GoogleApiError | null {
  const envelope = payload as GoogleApiEnvelope | null;
  const error = envelope?.error;
  if (!error) return null;
  if (typeof error === 'string') {
    return { status: error, message: envelope?.error_description ?? error, errors: [{ reason: error }] };
  }
  if (typeof error !== 'object') return null;
  return error;
}

export function googleErrorReason(error: GoogleApiError | null): string | undefined {
  if (!error) return undefined;
  const reason = error.errors?.find((item) => typeof item.reason === 'string' && item.reason.length > 0)?.reason;
  return reason ?? error.status ?? undefined;
}

export function isQuotaReason(reason: string | undefined): boolean {
  return reason !== undefined && QUOTA_REASONS.has(reason);
}

export function isRetryableUpload(status: number, reason: string | undefined): boolean {
  if (isQuotaReason(reason)) return false;
  if (reason !== undefined && CREDENTIAL_REASONS.has(reason)) return false;
  if (reason !== undefined && RATE_REASONS.has(reason)) return true;
  if (status === 404 || status === 410) return true;
  if (status === 429) return true;
  return status >= 500;
}

function statusFor(providerStatus: number, reason: string | undefined): HttpStatus {
  if (isQuotaReason(reason)) return HttpStatus.TOO_MANY_REQUESTS;
  if (providerStatus === 401) return HttpStatus.UNAUTHORIZED;
  if (providerStatus === 403) return reason === 'rateLimitExceeded' ? HttpStatus.TOO_MANY_REQUESTS : HttpStatus.FORBIDDEN;
  if (providerStatus === 400) return HttpStatus.BAD_REQUEST;
  if (providerStatus === 404) return HttpStatus.BAD_GATEWAY;
  if (providerStatus === 429) return HttpStatus.TOO_MANY_REQUESTS;
  return HttpStatus.BAD_GATEWAY;
}

function prefixFor(providerStatus: number, reason: string | undefined): string {
  if (isQuotaReason(reason)) {
    return 'A cota diária de uploads do YouTube acabou (videos.insert permite 100 uploads por dia); não adianta tentar de novo hoje.';
  }
  if (providerStatus === 401 || reason === 'invalid_grant' || reason === 'authError') {
    return 'O YOUTUBE_REFRESH_TOKEN foi recusado pelo Google (revogado, expirado ou emitido por outro client id).';
  }
  if (providerStatus === 403) {
    return 'O Google recusou o upload por permissão (confira o escopo youtube.upload e se o canal aceita uploads).';
  }
  if (providerStatus === 400) {
    return 'O YouTube rejeitou os metadados enviados.';
  }
  if (providerStatus === 404 || providerStatus === 410) {
    return 'A sessão de upload retomável expirou; é preciso abrir outra.';
  }
  if (providerStatus === 429) {
    return 'O YouTube limitou a frequência de requisições.';
  }
  return 'O YouTube respondeu com erro.';
}

export function toYouTubeException(providerStatus: number, payload: unknown, endpoint: string): PublishException {
  const error = googleErrorOf(payload);
  const reason = googleErrorReason(error);
  const retryable = isRetryableUpload(providerStatus, reason);
  const detail = error?.message?.trim();
  const suffix = reason ? ` (${reason})` : '';
  return new PublishException(statusFor(providerStatus, reason), `${prefixFor(providerStatus, reason)} ${detail ?? `HTTP ${providerStatus}`}${suffix}`, {
    platform: 'youtube',
    retryable,
    reason,
    providerStatus,
    endpoint,
  });
}

export function toTransportException(platform: PublishPlatform, endpoint: string, reason: string): PublishException {
  return new PublishException(HttpStatus.BAD_GATEWAY, `Não foi possível falar com ${endpoint}: ${reason}`, {
    platform,
    retryable: true,
    reason: 'transport',
    endpoint,
  });
}

export function permanent(platform: PublishPlatform, status: HttpStatus, message: string, reason: string): PublishException {
  return new PublishException(status, message, { platform, retryable: false, reason });
}
