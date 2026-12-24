import { classifyBrevoResponse, transportFailure } from './brevo-classify.js';
import type { BrevoPayload, BrevoVerdict, DeliveryAttemptResult } from './brevo-types.js';
import type { GatewayConfig } from './config.js';
import type { LogFields, Logger } from './logger.js';

export interface BrevoClientDeps {
  logger: Logger;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms).unref?.();
  });

export class BrevoClient {
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;
  private readonly logger: Logger;

  constructor(
    private readonly config: GatewayConfig['brevo'],
    deps: BrevoClientDeps,
  ) {
    this.fetchImpl = deps.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
    this.sleep = deps.sleep ?? defaultSleep;
    this.random = deps.random ?? Math.random;
    this.logger = deps.logger;
  }

  private backoffMs(attempt: number, retryAfterSeconds?: number): number {
    if (retryAfterSeconds) {
      return Math.min(retryAfterSeconds * 1000, this.config.maxDelayMs);
    }
    const exponential = Math.min(this.config.baseDelayMs * 2 ** (attempt - 1), this.config.maxDelayMs);
    const jitterFloor = exponential / 2;
    return Math.round(jitterFloor + this.random() * jitterFloor);
  }

  private async attempt(payload: BrevoPayload): Promise<BrevoVerdict> {
    try {
      const response = await this.fetchImpl(this.config.apiUrl, {
        method: 'POST',
        headers: {
          'api-key': this.config.apiKey,
          accept: 'application/json',
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
      const body = await response.text();
      return classifyBrevoResponse(response.status, body, response.headers.get('retry-after'));
    } catch (error) {
      return transportFailure(error);
    }
  }

  async send(payload: BrevoPayload, context: LogFields = {}): Promise<DeliveryAttemptResult> {
    let verdict: BrevoVerdict = {
      kind: 'rejected',
      smtpCode: 451,
      reason: 'not_attempted',
      detail: 'Delivery was not attempted',
      retryable: false,
      severity: 'error',
    };

    for (let attempt = 1; attempt <= this.config.maxAttempts; attempt += 1) {
      verdict = await this.attempt(payload);
      if (verdict.kind === 'accepted') {
        return { verdict, attempts: attempt };
      }
      const canRetry = verdict.retryable && attempt < this.config.maxAttempts;
      if (!canRetry) {
        return { verdict, attempts: attempt };
      }
      const delay = this.backoffMs(attempt, verdict.retryAfterSeconds);
      this.logger.warn('brevo.retry', {
        ...context,
        attempt,
        maxAttempts: this.config.maxAttempts,
        reason: verdict.reason,
        delayMs: delay,
      });
      await this.sleep(delay);
    }

    return { verdict, attempts: this.config.maxAttempts };
  }
}
