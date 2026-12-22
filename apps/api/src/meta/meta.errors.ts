import { BadGatewayException, HttpException, HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import { META_BLOCKED_MESSAGE } from './meta.config.js';

export interface GraphError {
  message: string;
  type?: string;
  code?: number;
  error_subcode?: number;
  error_user_title?: string;
  error_user_msg?: string;
  fbtrace_id?: string;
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
}

const TOKEN_CODES = new Set([102, 190, 463, 467]);
const PERMISSION_CODES = new Set([3, 10, 200, 272, 294, 298, 299, 368, 1609005]);
const RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 80000, 80004]);
const TRANSIENT_CODES = new Set([1, 2, 4, 17, 341, 613]);
const NOT_FOUND_CODES = new Set([803, 100_000]);
const TRANSIENT_SUBCODES = new Set([99, 1_487_742]);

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

export function isTransientGraphError(status: number, error: GraphError | null): boolean {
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
  const unique = [...new Set(parts.map((part) => part.trim()))];
  return unique.length > 0 ? unique.join(' — ') : 'A Meta recusou a requisição sem detalhar o motivo.';
}

function statusFor(httpStatus: number, error: GraphError): HttpStatus {
  const code = error.code;
  if (code !== undefined && TOKEN_CODES.has(code)) return HttpStatus.UNAUTHORIZED;
  if (code !== undefined && PERMISSION_CODES.has(code)) return HttpStatus.FORBIDDEN;
  if (code !== undefined && RATE_LIMIT_CODES.has(code)) return HttpStatus.TOO_MANY_REQUESTS;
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

export function toMetaException(httpStatus: number, error: GraphError, endpoint: string): MetaGraphException {
  const status = statusFor(httpStatus, error);
  const details: MetaErrorDetails = {
    metaCode: error.code,
    metaSubcode: error.error_subcode,
    metaType: error.type,
    fbtraceId: error.fbtrace_id,
    endpoint,
  };
  const trace = error.fbtrace_id ? ` [fbtrace_id ${error.fbtrace_id}]` : '';
  const codes = [error.code !== undefined ? `code ${error.code}` : null, error.error_subcode !== undefined ? `subcode ${error.error_subcode}` : null]
    .filter(Boolean)
    .join(', ');
  const suffix = codes ? ` (${codes})` : '';
  return new MetaGraphException(status, `${prefixFor(status, error)} ${describeGraphError(error)}${suffix}${trace}`, details);
}

export function toTransportException(endpoint: string, reason: string): HttpException {
  return new BadGatewayException(`Não foi possível falar com a Graph API em ${endpoint}: ${reason}`);
}
