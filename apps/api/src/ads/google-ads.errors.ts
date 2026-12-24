import {
  BadRequestException,
  ForbiddenException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';

export const NON_JSON_MARKER = '__googleAdsNonJsonBody';

export interface GoogleAdsFieldPathElement {
  fieldName?: string;
  index?: number;
}

export type ProtoDuration = string | { seconds?: string | number; nanos?: number };

export interface GoogleAdsPolicyViolationKey {
  policyName?: string;
  violatingText?: string;
}

export interface GoogleAdsPolicyTopicEntry {
  topic?: string;
  type?: 'UNSPECIFIED' | 'UNKNOWN' | 'PROHIBITED' | 'LIMITED' | 'FULLY_LIMITED' | 'DESCRIPTIVE' | 'BROADENING' | 'AREA_OF_INTEREST_ONLY';
  evidences?: unknown[];
  constraints?: unknown[];
}

export interface GoogleAdsWireErrorDetails {
  policyViolationDetails?: {
    externalPolicyDescription?: string;
    externalPolicyName?: string;
    isExemptible?: boolean;
    key?: GoogleAdsPolicyViolationKey;
  };
  policyFindingDetails?: {
    policyTopicEntries?: GoogleAdsPolicyTopicEntry[];
  };
  quotaErrorDetails?: {
    rateScope?: string;
    rateName?: string;
    retryDelay?: ProtoDuration;
  };
}

export interface GoogleAdsErrorEntry {
  errorCode?: Record<string, string>;
  message?: string;
  trigger?: { stringValue?: string; int64Value?: string; booleanValue?: boolean; doubleValue?: number };
  location?: { fieldPathElements?: GoogleAdsFieldPathElement[] };
  details?: GoogleAdsWireErrorDetails;
}

export interface GoogleAdsFailure {
  '@type'?: string;
  errors?: GoogleAdsErrorEntry[];
  requestId?: string;
}

export interface GoogleRpcRetryInfo {
  '@type'?: string;
  retryDelay?: ProtoDuration;
}

export interface GoogleRpcStatus {
  code?: number;
  message?: string;
  status?: string;
  details?: (GoogleAdsFailure | GoogleRpcRetryInfo)[];
}

export interface GoogleAdsErrorBody {
  error?: GoogleRpcStatus;
}

export interface GoogleAdsErrorDetail {
  code: string;
  message: string;
  fieldPath: string | null;
  operationIndex: number | null;
  trigger: string | null;
  policyTopics: string[];
  retryDelayMs: number | null;
}

export interface GoogleAdsErrorPayload {
  message: string;
  googleAds: {
    operation: string;
    httpStatus: number;
    status: string | null;
    requestId: string | null;
    retryable: boolean;
    retryAfterMs: number | null;
    hint: string | null;
    errors: GoogleAdsErrorDetail[];
  };
}

export interface ParsedGoogleAdsError {
  status: string | null;
  requestId: string | null;
  errors: GoogleAdsErrorDetail[];
  retryAfterMs: number | null;
  fallback: string | null;
}

const RETRYABLE_CODES = new Set([
  'RESOURCE_EXHAUSTED',
  'RESOURCE_TEMPORARILY_EXHAUSTED',
  'RATE_EXCEEDED',
  'INTERNAL_ERROR',
  'TRANSIENT_ERROR',
  'DEADLINE_EXCEEDED',
  'REQUEST_TIMEOUT',
]);

const RETRYABLE_STATUSES = new Set(['RESOURCE_EXHAUSTED', 'INTERNAL', 'UNAVAILABLE', 'DEADLINE_EXCEEDED', 'ABORTED']);

const HINTS: Record<string, string> = {
  CUSTOMER_NOT_ENABLED:
    'A conta do Google Ads existe mas ainda não está habilitada: conclua o faturamento (forma de pagamento aprovada) no Google Ads antes de ler ou criar campanhas.',
  NOT_ADS_USER: 'O usuário dono do refresh token não tem acesso ao Google Ads: refaça o consentimento OAuth com a conta que administra a MCC.',
  USER_PERMISSION_DENIED:
    'O usuário autenticado não tem permissão nesta conta: confirme o login-customer-id da MCC e o vínculo da conta operada com o gerenciador.',
  CUSTOMER_NOT_FOUND: 'O customer id informado não existe ou não está acessível por estas credenciais.',
  RESOURCE_EXHAUSTED: 'A cota da API foi excedida: espere o retryDelay informado antes de repetir a chamada.',
  RESOURCE_TEMPORARILY_EXHAUSTED: 'Cota temporariamente esgotada: a chamada pode ser repetida depois do retryDelay informado.',
  RATE_EXCEEDED: 'Limite de requisições por segundo excedido: espere o retryDelay informado antes de repetir a chamada.',
  REQUIRED_FIELD_MISSING: 'Falta um campo obrigatório na operação: veja fieldPath para saber exatamente qual.',
  POLICY_FINDING: 'A criação foi barrada pela política de anúncios: veja policyTopics para saber qual tópico reprovou.',
  POLICY_ERROR: 'A criação foi barrada pela política de anúncios: veja policyTopics para saber qual tópico reprovou.',
  INTERNAL_ERROR: 'Falha interna do Google Ads: a chamada pode ser repetida, o erro costuma ser transitório.',
  TRANSIENT_ERROR: 'Falha transitória do Google Ads: repita a chamada.',
  OAUTH_TOKEN_EXPIRED: 'O access token expirou: renove pelo refresh token e repita a chamada.',
  OAUTH_TOKEN_REVOKED: 'O refresh token foi revogado: refaça o consentimento OAuth da conta.',
  OAUTH_TOKEN_INVALID: 'O access token enviado é inválido: renove pelo refresh token.',
};

const SECRET_PATTERNS = [
  /Bearer\s+[A-Za-z0-9._~+/-]+=*/g,
  /ya29\.[A-Za-z0-9._~-]+/g,
  /1\/\/[A-Za-z0-9._~-]+/g,
  /GOCSPX-[A-Za-z0-9._~-]+/g,
  /"?(?:access_token|refresh_token|client_secret)"?\s*[:=]\s*"?[A-Za-z0-9._~+/-]+=*"?/gi,
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function redactSecrets(text: string): string {
  return SECRET_PATTERNS.reduce((acc, pattern) => acc.replace(pattern, '[redacted]'), text);
}

export function nonJsonBody(contentType: string | null, length: number): Record<string, unknown> {
  return { [NON_JSON_MARKER]: true, contentType: contentType ?? 'desconhecido', length };
}

function isNonJson(body: unknown): body is { contentType: string; length: number } {
  return isRecord(body) && body[NON_JSON_MARKER] === true;
}

export function httpStatusFromRpcCode(code: number | undefined): number {
  switch (code) {
    case 3:
    case 9:
    case 11:
      return HttpStatus.BAD_REQUEST;
    case 5:
      return HttpStatus.NOT_FOUND;
    case 7:
      return HttpStatus.FORBIDDEN;
    case 8:
      return HttpStatus.TOO_MANY_REQUESTS;
    case 16:
      return HttpStatus.UNAUTHORIZED;
    case 4:
      return HttpStatus.GATEWAY_TIMEOUT;
    case 14:
      return HttpStatus.SERVICE_UNAVAILABLE;
    default:
      return HttpStatus.INTERNAL_SERVER_ERROR;
  }
}

export function durationToMs(duration: ProtoDuration | undefined): number | null {
  if (duration === undefined || duration === null) return null;
  if (typeof duration === 'string') {
    const match = /^(\d+(?:\.\d+)?)s$/.exec(duration.trim());
    if (!match) return null;
    return Math.round(Number.parseFloat(match[1]) * 1000);
  }
  if (!isRecord(duration)) return null;
  const seconds = duration.seconds === undefined ? 0 : Number(duration.seconds);
  const nanos = duration.nanos === undefined ? 0 : Number(duration.nanos);
  if (!Number.isFinite(seconds) || !Number.isFinite(nanos)) return null;
  return Math.round(seconds * 1000 + nanos / 1_000_000);
}

function statusOf(body: unknown): GoogleRpcStatus | null {
  if (!isRecord(body)) return null;
  const error = body['error'];
  if (isRecord(error)) return error as GoogleRpcStatus;
  if (Array.isArray(body['errors'])) return { details: [body as GoogleAdsFailure] };
  return null;
}

function failuresOf(status: GoogleRpcStatus | null): GoogleAdsFailure[] {
  if (!status || !Array.isArray(status.details)) return [];
  return status.details.filter((detail): detail is GoogleAdsFailure => isRecord(detail) && Array.isArray(detail['errors']));
}

function retryInfoMs(status: GoogleRpcStatus | null): number | null {
  if (!status || !Array.isArray(status.details)) return null;
  for (const detail of status.details) {
    if (!isRecord(detail)) continue;
    const type = typeof detail['@type'] === 'string' ? detail['@type'] : '';
    if (type.endsWith('google.rpc.RetryInfo')) {
      const ms = durationToMs((detail as GoogleRpcRetryInfo).retryDelay);
      if (ms !== null) return ms;
    }
  }
  return null;
}

function codeOf(entry: GoogleAdsErrorEntry): string {
  const pairs = Object.entries(entry.errorCode ?? {}).filter(([, value]) => typeof value === 'string' && value.length > 0);
  if (pairs.length === 0) return 'UNKNOWN';
  const [group, value] = pairs[0];
  const named = group.charAt(0).toUpperCase() + group.slice(1);
  return `${named}.${value}`;
}

function fieldPathOf(entry: GoogleAdsErrorEntry): string | null {
  const elements = entry.location?.fieldPathElements ?? [];
  if (elements.length === 0) return null;
  return elements
    .map((element) => `${element.fieldName ?? '?'}${typeof element.index === 'number' ? `[${element.index}]` : ''}`)
    .join('.');
}

function operationIndexOf(entry: GoogleAdsErrorEntry): number | null {
  for (const element of entry.location?.fieldPathElements ?? []) {
    if (element.fieldName === 'operations' && typeof element.index === 'number') return element.index;
  }
  return null;
}

function triggerOf(entry: GoogleAdsErrorEntry): string | null {
  const trigger = entry.trigger;
  if (!trigger) return null;
  const value = trigger.stringValue ?? trigger.int64Value ?? trigger.booleanValue ?? trigger.doubleValue;
  return value === undefined ? null : String(value);
}

function policyTopicsOf(entry: GoogleAdsErrorEntry): string[] {
  const topics: string[] = [];
  for (const topic of entry.details?.policyFindingDetails?.policyTopicEntries ?? []) {
    const name = topic.topic?.trim();
    if (!name) continue;
    topics.push(topic.type ? `${name} (${topic.type})` : name);
  }
  const violation = entry.details?.policyViolationDetails?.key?.policyName?.trim();
  if (violation && !topics.includes(violation)) topics.push(violation);
  return topics;
}

export function parseGoogleAdsError(body: unknown): ParsedGoogleAdsError {
  const status = statusOf(body);
  const details: GoogleAdsErrorDetail[] = [];
  let requestId: string | null = null;
  let retryAfterMs = retryInfoMs(status);

  for (const failure of failuresOf(status)) {
    if (!requestId && failure.requestId) requestId = failure.requestId;
    for (const entry of failure.errors ?? []) {
      const delay = durationToMs(entry.details?.quotaErrorDetails?.retryDelay);
      if (delay !== null && (retryAfterMs === null || delay > retryAfterMs)) retryAfterMs = delay;
      details.push({
        code: codeOf(entry),
        message: redactSecrets(entry.message?.trim() || 'Erro sem descrição retornado pela Google Ads API.'),
        fieldPath: fieldPathOf(entry),
        operationIndex: operationIndexOf(entry),
        trigger: triggerOf(entry),
        policyTopics: policyTopicsOf(entry),
        retryDelayMs: delay,
      });
    }
  }

  return { status: status?.status ?? null, requestId, errors: details, retryAfterMs, fallback: fallbackMessage(body, status) };
}

function fallbackMessage(body: unknown, status: GoogleRpcStatus | null): string | null {
  if (isNonJson(body)) {
    return `a resposta não era JSON (content-type ${body.contentType}, ${body.length} bytes), provavelmente um proxy ou balanceador no caminho`;
  }
  if (typeof body === 'string' && body.trim()) return 'a resposta não era JSON, provavelmente um proxy ou balanceador no caminho';
  if (status && typeof status.message === 'string' && status.message.trim()) return redactSecrets(status.message.trim());
  if (!isRecord(body)) return null;
  if (typeof body['message'] === 'string' && body['message'].trim()) return redactSecrets(body['message'].trim());
  if (typeof body['error_description'] === 'string' && body['error_description'].trim()) {
    return redactSecrets(body['error_description'].trim());
  }
  if (typeof body['error'] === 'string' && body['error'].trim()) return redactSecrets(body['error'].trim());
  return null;
}

export function extractGoogleAdsErrors(body: unknown): GoogleAdsErrorDetail[] {
  return parseGoogleAdsError(body).errors;
}

export function extractRequestId(body: unknown): string | null {
  return parseGoogleAdsError(body).requestId;
}

export function describeGoogleAdsErrors(details: GoogleAdsErrorDetail[]): string {
  return details
    .map((detail) => {
      const where = detail.fieldPath ? ` em ${detail.fieldPath}` : '';
      return `${detail.code}${where}: ${detail.message}`;
    })
    .join(' | ');
}

function hintOf(details: GoogleAdsErrorDetail[], httpStatus: number): string | null {
  for (const detail of details) {
    const value = detail.code.split('.').pop() ?? '';
    const hint = HINTS[value];
    if (hint) return hint;
  }
  if (httpStatus === HttpStatus.TOO_MANY_REQUESTS) return HINTS['RATE_EXCEEDED'];
  if (httpStatus >= 500) return HINTS['INTERNAL_ERROR'];
  return null;
}

export function isRetryable(httpStatus: number, body: unknown): boolean {
  if (httpStatus === HttpStatus.TOO_MANY_REQUESTS || httpStatus === HttpStatus.REQUEST_TIMEOUT || httpStatus >= 500) return true;
  const parsed = parseGoogleAdsError(body);
  if (parsed.status && RETRYABLE_STATUSES.has(parsed.status)) return true;
  return parsed.errors.some((detail) => RETRYABLE_CODES.has(detail.code.split('.').pop() ?? ''));
}

export function retryAfterMs(body: unknown, headers?: Headers): number | null {
  const parsed = parseGoogleAdsError(body);
  if (parsed.retryAfterMs !== null) return parsed.retryAfterMs;
  const header = headers?.get('retry-after');
  if (!header) return null;
  const seconds = Number.parseFloat(header);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
  const date = Date.parse(header);
  if (Number.isFinite(date)) return Math.max(0, date - Date.now());
  return null;
}

export function hasFatalAuthError(body: unknown): boolean {
  const fatal = new Set(['NOT_ADS_USER', 'USER_PERMISSION_DENIED', 'CUSTOMER_NOT_ENABLED', 'CUSTOMER_NOT_FOUND']);
  return parseGoogleAdsError(body).errors.some((detail) => fatal.has(detail.code.split('.').pop() ?? ''));
}

export function googleAdsPayload(operation: string, httpStatus: number, body: unknown): GoogleAdsErrorPayload {
  const parsed = parseGoogleAdsError(body);
  const described = parsed.errors.length > 0 ? describeGoogleAdsErrors(parsed.errors) : parsed.fallback;
  const hint = hintOf(parsed.errors, httpStatus);
  const head = `Google Ads (${operation}) respondeu ${httpStatus}${described ? `: ${described}` : ''}`;
  return {
    message: redactSecrets(hint ? `${head} — ${hint}` : head),
    googleAds: {
      operation,
      httpStatus,
      status: parsed.status,
      requestId: parsed.requestId,
      retryable: isRetryable(httpStatus, body),
      retryAfterMs: parsed.retryAfterMs,
      hint,
      errors: parsed.errors,
    },
  };
}

export function googleAdsException(operation: string, httpStatus: number, body: unknown): HttpException {
  const payload = googleAdsPayload(operation, httpStatus, body);
  switch (httpStatus) {
    case HttpStatus.BAD_REQUEST:
      return new BadRequestException(payload);
    case HttpStatus.UNAUTHORIZED:
      return new UnauthorizedException(payload);
    case HttpStatus.FORBIDDEN:
      return new ForbiddenException(payload);
    case HttpStatus.NOT_FOUND:
      return new NotFoundException(payload);
    case HttpStatus.REQUEST_TIMEOUT:
    case HttpStatus.GATEWAY_TIMEOUT:
      return new GatewayTimeoutException(payload);
    case HttpStatus.TOO_MANY_REQUESTS:
      return new HttpException(payload, HttpStatus.TOO_MANY_REQUESTS);
    default:
      return new ServiceUnavailableException(payload);
  }
}

export function partialFailureException(operation: string, status: GoogleRpcStatus): HttpException {
  return googleAdsException(operation, httpStatusFromRpcCode(status.code ?? 3), { error: status });
}

export function streamChunkException(operation: string, status: GoogleRpcStatus): HttpException {
  return googleAdsException(operation, httpStatusFromRpcCode(status.code), { error: status });
}

export function oauthException(httpStatus: number, body: unknown): HttpException {
  const parsed = parseGoogleAdsError(body);
  const code = isRecord(body) && typeof body['error'] === 'string' ? body['error'] : null;
  const described = parsed.fallback ? `: ${redactSecrets(parsed.fallback)}` : '';
  if (code === 'invalid_grant') {
    return new UnauthorizedException({
      message: `O refresh token do Google Ads não vale mais (invalid_grant)${described} — refaça o consentimento OAuth e grave um novo GOOGLE_ADS_REFRESH_TOKEN.`,
      googleAds: { operation: 'oauth token', httpStatus, status: 'invalid_grant', requestId: null, retryable: false, retryAfterMs: null, hint: null, errors: [] },
    });
  }
  if (code === 'invalid_client') {
    return new UnauthorizedException({
      message: `As credenciais OAuth do Google Ads foram recusadas (invalid_client)${described} — confira GOOGLE_ADS_OAUTH_CLIENT_ID e GOOGLE_ADS_OAUTH_CLIENT_SECRET.`,
      googleAds: { operation: 'oauth token', httpStatus, status: 'invalid_client', requestId: null, retryable: false, retryAfterMs: null, hint: null, errors: [] },
    });
  }
  return googleAdsException('oauth token', httpStatus, body);
}

export function timeoutException(operation: string, timeoutMs: number): HttpException {
  return new GatewayTimeoutException({
    message: `Google Ads (${operation}) não respondeu em ${timeoutMs}ms e a chamada foi abortada.`,
    googleAds: {
      operation,
      httpStatus: HttpStatus.GATEWAY_TIMEOUT,
      status: 'DEADLINE_EXCEEDED',
      requestId: null,
      retryable: true,
      retryAfterMs: null,
      hint: 'A chamada estourou o tempo limite: repita com menos linhas por página ou aumente GOOGLE_ADS_TIMEOUT_MS.',
      errors: [],
    },
  });
}

export function transportException(operation: string, reason: string): HttpException {
  return new ServiceUnavailableException({
    message: redactSecrets(`Não foi possível falar com a Google Ads API (${operation}): ${reason}`),
    googleAds: {
      operation,
      httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
      status: 'UNAVAILABLE',
      requestId: null,
      retryable: true,
      retryAfterMs: null,
      hint: null,
      errors: [],
    },
  });
}
