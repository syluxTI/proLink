import type { BrevoVerdict } from './brevo-types.js';

const MAX_DETAIL = 160;

export function singleLine(value: string, limit = MAX_DETAIL): string {
  return value
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit);
}

function parseBody(body: string): Record<string, unknown> | null {
  const trimmed = body.trim();
  if (!trimmed) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function extractMessageId(payload: Record<string, unknown>): string | null {
  const single = payload.messageId;
  if (typeof single === 'string' && single.trim()) return single.trim();
  const many = payload.messageIds;
  if (Array.isArray(many)) {
    const first = many.find((item) => typeof item === 'string' && item.trim());
    if (typeof first === 'string') return first.trim();
  }
  return null;
}

function bodyCode(payload: Record<string, unknown> | null, fallback: string): string {
  const code = payload?.code;
  return typeof code === 'string' && code.trim() ? code.trim() : fallback;
}

function bodyMessage(payload: Record<string, unknown> | null, fallback: string): string {
  const message = payload?.message;
  return typeof message === 'string' && message.trim() ? singleLine(message) : fallback;
}

function retryAfter(header: string | null | undefined, payload: Record<string, unknown> | null): number | undefined {
  const raw = header?.trim();
  if (raw) {
    const seconds = Number.parseInt(raw, 10);
    if (Number.isFinite(seconds) && seconds > 0) return seconds;
    const asDate = Date.parse(raw);
    if (Number.isFinite(asDate)) {
      const delta = Math.ceil((asDate - Date.now()) / 1000);
      if (delta > 0) return delta;
    }
  }
  const fromBody = payload?.retryAfter;
  if (typeof fromBody === 'number' && Number.isFinite(fromBody) && fromBody > 0) return Math.ceil(fromBody);
  return undefined;
}

export function classifyBrevoResponse(
  status: number,
  body: string,
  retryAfterHeader?: string | null,
): BrevoVerdict {
  const payload = parseBody(body);

  if (status >= 200 && status < 300) {
    if (!payload) {
      return {
        kind: 'rejected',
        smtpCode: 451,
        reason: 'unparseable_success_body',
        detail: `Brevo answered ${status} with a body that is not JSON`,
        retryable: false,
        severity: 'error',
      };
    }
    const messageId = extractMessageId(payload);
    if (!messageId) {
      return {
        kind: 'rejected',
        smtpCode: 451,
        reason: 'missing_message_id',
        detail: `Brevo answered ${status} without a messageId`,
        retryable: false,
        severity: 'error',
      };
    }
    return { kind: 'accepted', messageId };
  }

  if (status === 400) {
    const code = bodyCode(payload, 'invalid_parameter');
    return {
      kind: 'rejected',
      smtpCode: 550,
      reason: code,
      detail: bodyMessage(payload, 'Brevo rejected the message as invalid'),
      retryable: false,
      severity: 'warn',
    };
  }

  if (status === 401) {
    return {
      kind: 'rejected',
      smtpCode: 451,
      reason: bodyCode(payload, 'unauthorized'),
      detail: 'Brevo refused the API key, check BREVO_API_KEY',
      retryable: false,
      severity: 'error',
    };
  }

  if (status === 402) {
    return {
      kind: 'rejected',
      smtpCode: 451,
      reason: bodyCode(payload, 'not_enough_credits'),
      detail: bodyMessage(payload, 'Brevo account has no credits left'),
      retryable: false,
      severity: 'error',
    };
  }

  if (status === 403) {
    return {
      kind: 'rejected',
      smtpCode: 451,
      reason: bodyCode(payload, 'account_blocked'),
      detail: bodyMessage(payload, 'Brevo account is blocked or the sender is not authorised'),
      retryable: false,
      severity: 'error',
    };
  }

  if (status === 404) {
    return {
      kind: 'rejected',
      smtpCode: 451,
      reason: bodyCode(payload, 'not_found'),
      detail: bodyMessage(payload, 'Brevo endpoint or resource not found, check BREVO_API_URL'),
      retryable: false,
      severity: 'error',
    };
  }

  if (status === 429) {
    const seconds = retryAfter(retryAfterHeader, payload);
    return {
      kind: 'rejected',
      smtpCode: 451,
      reason: bodyCode(payload, 'too_many_requests'),
      detail: seconds
        ? `Brevo rate limit reached, retry in ${seconds}s`
        : 'Brevo rate limit reached, retry later',
      retryable: true,
      severity: 'warn',
      ...(seconds ? { retryAfterSeconds: seconds } : {}),
    };
  }

  if (status >= 500) {
    return {
      kind: 'rejected',
      smtpCode: 451,
      reason: 'brevo_server_error',
      detail: `Brevo answered ${status}, retry later`,
      retryable: true,
      severity: 'warn',
    };
  }

  return {
    kind: 'rejected',
    smtpCode: 451,
    reason: bodyCode(payload, 'brevo_client_error'),
    detail: bodyMessage(payload, `Brevo answered ${status}`),
    retryable: false,
    severity: 'error',
  };
}

export function transportFailure(error: unknown): BrevoVerdict {
  const name = error instanceof Error ? error.name : 'Error';
  const aborted = name === 'AbortError' || name === 'TimeoutError';
  return {
    kind: 'rejected',
    smtpCode: 451,
    reason: aborted ? 'timeout' : 'network_error',
    detail: aborted ? 'Brevo API did not answer in time' : 'Could not reach the Brevo API',
    retryable: true,
    severity: 'warn',
  };
}
