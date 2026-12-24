import { BadGatewayException, HttpException, HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import { META_BLOCKED_MESSAGE } from './meta.config.js';
import type { MetaAdAccountUsage, MetaAppUsage, MetaBusinessUseCaseUsage, MetaRateLimitUsage } from './meta.types.js';

export interface GraphError {
  message: string;
  type?: string;
  code?: number;
  error_subcode?: number;
  error_user_title?: string;
  error_user_msg?: string;
  fbtrace_id?: string;
  is_transient?: boolean;
  error_data?: unknown;
}

export interface GraphErrorEnvelope {
  error?: GraphError;
}

export interface MetaErrorDetails {
  metaCode?: number;
  metaSubcode?: number;
  metaType?: string;
  fbtraceId?: string;
  endpoint?: string;
  userTitle?: string;
  userMessage?: string;
  retryAfterMs?: number;
  usage?: MetaRateLimitUsage;
}

const SECRET_PATTERNS: [RegExp, string][] = [
  [/\b(access_token|input_token|appsecret_proof|client_secret|app_secret)=[^&\s"']+/gi, '$1=[redacted]'],
  [/\bBearer\s+[A-Za-z0-9._|-]+/gi, 'Bearer [redacted]'],
  [/\bEAA[A-Za-z0-9._-]{10,}/g, '[redacted-token]'],
  [/\b[0-9a-f]{64}\b/gi, '[redacted-proof]'],
];

export function redactSecrets(value: string): string {
  let output = value;
  for (const [pattern, replacement] of SECRET_PATTERNS) output = output.replace(pattern, replacement);
  return output;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function parseJsonHeader(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function appUsageOf(raw: string | null): MetaAppUsage | null {
  const parsed = parseJsonHeader(raw) as Record<string, unknown> | null;
  if (!parsed || typeof parsed !== 'object') return null;
  return {
    callCount: numberOrNull(parsed['call_count']),
    totalCputime: numberOrNull(parsed['total_cputime']),
    totalTime: numberOrNull(parsed['total_time']),
  };
}

function adAccountUsageOf(raw: string | null): MetaAdAccountUsage | null {
  const parsed = parseJsonHeader(raw) as Record<string, unknown> | null;
  if (!parsed || typeof parsed !== 'object') return null;
  return {
    utilizationPct: numberOrNull(parsed['acc_id_util_pct']),
    resetTimeDurationSeconds: numberOrNull(parsed['reset_time_duration']),
    accessTier: typeof parsed['ads_api_access_tier'] === 'string' ? parsed['ads_api_access_tier'] : null,
  };
}

function businessUsageOf(raw: string | null): MetaBusinessUseCaseUsage[] {
  const parsed = parseJsonHeader(raw) as Record<string, unknown> | null;
  if (!parsed || typeof parsed !== 'object') return [];
  const rows: MetaBusinessUseCaseUsage[] = [];
  for (const [businessId, entries] of Object.entries(parsed)) {
    if (!Array.isArray(entries)) continue;
    for (const entry of entries as Record<string, unknown>[]) {
      rows.push({
        businessId,
        type: typeof entry['type'] === 'string' ? entry['type'] : null,
        callCount: numberOrNull(entry['call_count']),
        totalCputime: numberOrNull(entry['total_cputime']),
        totalTime: numberOrNull(entry['total_time']),
        estimatedTimeToRegainAccessMinutes: numberOrNull(entry['estimated_time_to_regain_access']),
      });
    }
  }
  return rows;
}

export const RATE_LIMIT_HEADERS = ['x-app-usage', 'x-ad-account-usage', 'x-business-use-case-usage'] as const;

export const RATE_LIMIT_SAFE_UTILIZATION_PCT = 90;

export function parseRateLimitUsage(headers: Headers): MetaRateLimitUsage {
  const app = appUsageOf(headers.get('x-app-usage'));
  const adAccount = adAccountUsageOf(headers.get('x-ad-account-usage'));
  const businessUseCase = businessUsageOf(headers.get('x-business-use-case-usage'));
  const waitMinutes = businessUseCase.reduce((worst, row) => Math.max(worst, row.estimatedTimeToRegainAccessMinutes ?? 0), 0);
  const accountReset = adAccount?.resetTimeDurationSeconds ?? 0;
  const retryAfterMs = waitMinutes > 0 ? waitMinutes * 60_000 : accountReset > 0 ? accountReset * 1_000 : null;
  const throttled =
    (adAccount?.utilizationPct ?? 0) >= RATE_LIMIT_SAFE_UTILIZATION_PCT ||
    (app?.callCount ?? 0) >= RATE_LIMIT_SAFE_UTILIZATION_PCT ||
    businessUseCase.some(
      (row) => (row.callCount ?? 0) >= RATE_LIMIT_SAFE_UTILIZATION_PCT || (row.estimatedTimeToRegainAccessMinutes ?? 0) > 0,
    );
  return { app, adAccount, businessUseCase, throttled, retryAfterMs };
}

const TOKEN_CODES = new Set([102, 190, 463, 467]);
const TOKEN_SUBCODES = new Set([458, 459, 460, 463, 464, 467, 492]);
const PERMISSION_CODES = new Set([3, 10, 200, 272, 294, 298, 299, 1609005]);
const POLICY_CODES = new Set([368]);
const RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80000, 80001, 80002, 80003, 80004, 80005, 80006, 80008, 80014]);
const TRANSIENT_CODES = new Set([1, 2, 4, 17, 341, 613]);
const NOT_FOUND_CODES = new Set([803, 100_000]);
const TRANSIENT_SUBCODES = new Set([99, 1_487_742]);
const HIDDEN_PERMISSION_SUBCODES = new Set([33, 3_018_001]);

export class MetaNotConfiguredException extends ServiceUnavailableException {
  constructor(missing: string[] = []) {
    super({
      message: META_BLOCKED_MESSAGE,
      missing,
    });
  }
}

export class MetaGraphException extends HttpException {
  readonly details: MetaErrorDetails;

  constructor(status: HttpStatus, message: string, details: MetaErrorDetails) {
    super({ message, ...details }, status);
    this.details = details;
  }
}

export function graphErrorOf(payload: unknown): GraphError | null {
  const error = (payload as GraphErrorEnvelope | null)?.error;
  if (!error || typeof error !== 'object') return null;
  return error;
}

export function isTokenError(error: GraphError | null): boolean {
  if (!error) return false;
  if (error.code !== undefined && TOKEN_CODES.has(error.code)) return true;
  if (error.code === 190) return true;
  return error.code === 102 && error.error_subcode !== undefined && TOKEN_SUBCODES.has(error.error_subcode);
}

export function isHiddenPermissionError(error: GraphError | null): boolean {
  if (!error) return false;
  return error.code === 100 && error.error_subcode !== undefined && HIDDEN_PERMISSION_SUBCODES.has(error.error_subcode);
}

export function isMissingPermissionError(error: GraphError | null): boolean {
  if (!error) return false;
  if (error.code !== undefined && PERMISSION_CODES.has(error.code)) return true;
  return isHiddenPermissionError(error);
}

export function isRateLimitError(error: GraphError | null): boolean {
  return Boolean(error && error.code !== undefined && RATE_LIMIT_CODES.has(error.code));
}

export function isPolicyBlockError(error: GraphError | null): boolean {
  return Boolean(error && error.code !== undefined && POLICY_CODES.has(error.code));
}

export function isTransientGraphError(status: number, error: GraphError | null): boolean {
  if (error?.is_transient === true) return true;
  if (isTokenError(error) || isMissingPermissionError(error) || isPolicyBlockError(error)) return false;
  if (status >= 500) return true;
  if (status === 429) return true;
  if (!error) return false;
  if (error.code !== undefined && TRANSIENT_CODES.has(error.code)) return true;
  return error.error_subcode !== undefined && TRANSIENT_SUBCODES.has(error.error_subcode);
}

export function describeGraphError(error: GraphError): string {
  const parts = [error.error_user_title, error.error_user_msg, error.message].filter(
    (part): part is string => typeof part === 'string' && part.trim().length > 0,
  );
  const unique = [...new Set(parts.map((part) => redactSecrets(part.trim())))];
  return unique.length > 0 ? unique.join(' — ') : 'A Meta recusou a requisição sem detalhar o motivo.';
}

export function advertiserMessage(error: GraphError): string | undefined {
  const text = [error.error_user_title, error.error_user_msg]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .map((part) => redactSecrets(part.trim()))
    .join(': ');
  return text.length > 0 ? text : undefined;
}

function statusFor(httpStatus: number, error: GraphError): HttpStatus {
  const code = error.code;
  if (isTokenError(error)) return HttpStatus.UNAUTHORIZED;
  if (isPolicyBlockError(error)) return HttpStatus.FORBIDDEN;
  if (isHiddenPermissionError(error)) return HttpStatus.NOT_FOUND;
  if (code !== undefined && PERMISSION_CODES.has(code)) return HttpStatus.FORBIDDEN;
  if (isRateLimitError(error)) return HttpStatus.TOO_MANY_REQUESTS;
  if (code !== undefined && NOT_FOUND_CODES.has(code)) return HttpStatus.NOT_FOUND;
  if (code === 100) return HttpStatus.BAD_REQUEST;
  if (code === 1 || code === 2) return HttpStatus.BAD_GATEWAY;
  if (httpStatus === 400) return HttpStatus.BAD_REQUEST;
  if (httpStatus === 401) return HttpStatus.UNAUTHORIZED;
  if (httpStatus === 403) return HttpStatus.FORBIDDEN;
  if (httpStatus === 404) return HttpStatus.NOT_FOUND;
  if (httpStatus === 429) return HttpStatus.TOO_MANY_REQUESTS;
  if (httpStatus >= 500) return HttpStatus.BAD_GATEWAY;
  return HttpStatus.BAD_GATEWAY;
}

function prefixFor(status: HttpStatus, error: GraphError): string {
  if (isPolicyBlockError(error)) {
    return 'A Meta bloqueou temporariamente essa ação por política de anúncios: aguarde a liberação antes de tentar de novo.';
  }
  if (isHiddenPermissionError(error)) {
    return 'O objeto não existe OU o token não tem permissão para enxergá-lo (a Meta devolve os dois casos como inexistente).';
  }
  if (error.code === 200) {
    return 'Falta permissão no token: a Meta exige ads_management aprovada no App Review para essa chamada.';
  }
  if (status === HttpStatus.UNAUTHORIZED) {
    return 'O META_SYSTEM_USER_TOKEN foi recusado pela Meta (token inválido, expirado ou revogado).';
  }
  if (status === HttpStatus.FORBIDDEN) {
    return 'O System User não tem permissão para essa operação (verifique ads_management, o acesso ao portfólio e o App Review).';
  }
  if (status === HttpStatus.TOO_MANY_REQUESTS) {
    return 'A Meta aplicou limite de requisições nessa conta de anúncios.';
  }
  if (status === HttpStatus.NOT_FOUND) {
    return 'O objeto informado não existe ou não está visível para esse token.';
  }
  if (error.code === 100) {
    return 'A Meta rejeitou os parâmetros enviados.';
  }
  return 'A Meta respondeu com erro.';
}

export function toMetaException(httpStatus: number, error: GraphError, endpoint: string, usage?: MetaRateLimitUsage): MetaGraphException {
  const status = statusFor(httpStatus, error);
  const details: MetaErrorDetails = {
    metaCode: error.code,
    metaSubcode: error.error_subcode,
    metaType: error.type,
    fbtraceId: error.fbtrace_id,
    endpoint,
    ...(error.error_user_title ? { userTitle: redactSecrets(error.error_user_title) } : {}),
    ...(error.error_user_msg ? { userMessage: redactSecrets(error.error_user_msg) } : {}),
    ...(usage ? { usage } : {}),
    ...(usage?.retryAfterMs ? { retryAfterMs: usage.retryAfterMs } : {}),
  };
  const trace = error.fbtrace_id ? ` [fbtrace_id ${error.fbtrace_id}]` : '';
  const codes = [error.code !== undefined ? `code ${error.code}` : null, error.error_subcode !== undefined ? `subcode ${error.error_subcode}` : null]
    .filter(Boolean)
    .join(', ');
  const suffix = codes ? ` (${codes})` : '';
  return new MetaGraphException(status, redactSecrets(`${prefixFor(status, error)} ${describeGraphError(error)}${suffix}${trace}`), details);
}

export function toTransportException(endpoint: string, reason: string): HttpException {
  return new BadGatewayException(redactSecrets(`Não foi possível falar com a Graph API em ${endpoint}: ${reason}`));
}
