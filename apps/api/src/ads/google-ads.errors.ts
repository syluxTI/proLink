import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';

export interface GoogleAdsFieldPathElement {
  fieldName?: string;
  index?: number;
}

export interface GoogleAdsErrorEntry {
  errorCode?: Record<string, string>;
  message?: string;
  trigger?: { stringValue?: string; int64Value?: string; booleanValue?: boolean; doubleValue?: number };
  location?: { fieldPathElements?: GoogleAdsFieldPathElement[] };
}

export interface GoogleAdsFailure {
  '@type'?: string;
  errors?: GoogleAdsErrorEntry[];
  requestId?: string;
}

export interface GoogleRpcStatus {
  code?: number;
  message?: string;
  status?: string;
  details?: GoogleAdsFailure[];
}

export interface GoogleAdsErrorBody {
  error?: GoogleRpcStatus;
}

export interface GoogleAdsErrorDetail {
  code: string;
  message: string;
  fieldPath: string | null;
  trigger: string | null;
}

export interface GoogleAdsErrorPayload {
  message: string;
  googleAds: {
    operation: string;
    httpStatus: number;
    status: string | null;
    requestId: string | null;
    errors: GoogleAdsErrorDetail[];
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function failures(body: unknown): GoogleAdsFailure[] {
  if (!isRecord(body)) return [];
  const direct = Array.isArray(body) ? (body as unknown[]) : [body];
  const envelopes = direct.filter(isRecord);
  const collected: GoogleAdsFailure[] = [];
  for (const envelope of envelopes) {
    const error = envelope['error'];
    const details = isRecord(error) ? error['details'] : undefined;
    if (Array.isArray(details)) {
      for (const detail of details) {
        if (isRecord(detail) && Array.isArray(detail['errors'])) collected.push(detail as GoogleAdsFailure);
      }
    }
    if (Array.isArray(envelope['errors'])) collected.push(envelope as GoogleAdsFailure);
  }
  return collected;
}

function codeOf(entry: GoogleAdsErrorEntry): string {
  const pairs = Object.entries(entry.errorCode ?? {}).filter(([, value]) => typeof value === 'string' && value.length > 0);
  if (pairs.length === 0) return 'UNKNOWN';
  const [group, value] = pairs[0];
  return `${group}.${value}`;
}

function fieldPathOf(entry: GoogleAdsErrorEntry): string | null {
  const elements = entry.location?.fieldPathElements ?? [];
  if (elements.length === 0) return null;
  return elements
    .map((element) => `${element.fieldName ?? '?'}${typeof element.index === 'number' ? `[${element.index}]` : ''}`)
    .join('.');
}

function triggerOf(entry: GoogleAdsErrorEntry): string | null {
  const trigger = entry.trigger;
  if (!trigger) return null;
  const value = trigger.stringValue ?? trigger.int64Value ?? trigger.booleanValue ?? trigger.doubleValue;
  return value === undefined ? null : String(value);
}

export function extractGoogleAdsErrors(body: unknown): GoogleAdsErrorDetail[] {
  const details: GoogleAdsErrorDetail[] = [];
  for (const failure of failures(body)) {
    for (const entry of failure.errors ?? []) {
      details.push({
        code: codeOf(entry),
        message: entry.message?.trim() || 'Erro sem descrição retornado pela Google Ads API.',
        fieldPath: fieldPathOf(entry),
        trigger: triggerOf(entry),
      });
    }
  }
  return details;
}

export function extractRequestId(body: unknown): string | null {
  for (const failure of failures(body)) {
    if (failure.requestId) return failure.requestId;
  }
  return null;
}

export function describeGoogleAdsErrors(details: GoogleAdsErrorDetail[]): string {
  return details
    .map((detail) => {
      const where = detail.fieldPath ? ` em ${detail.fieldPath}` : '';
      return `${detail.code}${where}: ${detail.message}`;
    })
    .join(' | ');
}

function fallbackMessage(body: unknown): string | null {
  if (typeof body === 'string' && body.trim()) return body.trim().slice(0, 500);
  if (!isRecord(body)) return null;
  const error = body['error'];
  if (isRecord(error) && typeof error['message'] === 'string' && error['message'].trim()) return error['message'].trim();
  if (typeof body['message'] === 'string' && body['message'].trim()) return body['message'].trim();
  if (typeof body['error_description'] === 'string') return body['error_description'];
  return null;
}

function statusOf(body: unknown): string | null {
  if (!isRecord(body)) return null;
  const error = body['error'];
  if (isRecord(error) && typeof error['status'] === 'string') return error['status'];
  return null;
}

export function googleAdsPayload(operation: string, httpStatus: number, body: unknown): GoogleAdsErrorPayload {
  const errors = extractGoogleAdsErrors(body);
  const described = errors.length > 0 ? describeGoogleAdsErrors(errors) : fallbackMessage(body);
  return {
    message: `Google Ads (${operation}) respondeu ${httpStatus}${described ? `: ${described}` : ''}`,
    googleAds: {
      operation,
      httpStatus,
      status: statusOf(body),
      requestId: extractRequestId(body),
      errors,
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
    case HttpStatus.TOO_MANY_REQUESTS:
      return new HttpException(payload, HttpStatus.TOO_MANY_REQUESTS);
    default:
      return new ServiceUnavailableException(payload);
  }
}

export function partialFailureException(operation: string, status: GoogleRpcStatus): HttpException {
  return googleAdsException(operation, HttpStatus.BAD_REQUEST, { error: status });
}
