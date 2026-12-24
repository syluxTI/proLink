import { simpleParser, type ParsedMail } from 'mailparser';
import type { BrevoClient } from './brevo-client.js';
import { singleLine } from './brevo-classify.js';
import type { GatewayConfig } from './config.js';
import type { IdempotencyStore } from './idempotency.js';
import type { Logger } from './logger.js';
import { buildBrevoPayload, MappingError, type Envelope } from './mapping.js';
import { domainsOf, fingerprint } from './privacy.js';

export interface SmtpReply {
  code: number;
  text: string;
}

export interface DeliveryRequest {
  raw: Buffer;
  envelope: Envelope;
  connectionId: string;
}

export interface DeliveryStats {
  received: number;
  accepted: number;
  deduplicated: number;
  rejectedPermanent: number;
  rejectedTemporary: number;
}

export interface DeliveryDeps {
  logger: Logger;
  client: BrevoClient;
  idempotency: IdempotencyStore;
  parse?: (raw: Buffer) => Promise<ParsedMail>;
}

export class DeliveryService {
  private readonly stats: DeliveryStats = {
    received: 0,
    accepted: 0,
    deduplicated: 0,
    rejectedPermanent: 0,
    rejectedTemporary: 0,
  };

  private readonly parse: (raw: Buffer) => Promise<ParsedMail>;

  constructor(
    private readonly config: GatewayConfig,
    private readonly deps: DeliveryDeps,
  ) {
    this.parse = deps.parse ?? ((raw) => simpleParser(raw));
  }

  snapshot(): DeliveryStats {
    return { ...this.stats };
  }

  async deliver(request: DeliveryRequest): Promise<SmtpReply> {
    this.stats.received += 1;
    const logger = this.deps.logger.child({ cid: request.connectionId });

    let parsed: ParsedMail;
    try {
      parsed = await this.parse(request.raw);
    } catch (error) {
      this.stats.rejectedPermanent += 1;
      logger.warn('mail.parse_failed', { reason: (error as Error).name, bytes: request.raw.length });
      return { code: 550, text: 'Error: message could not be parsed' };
    }

    const messageKey = parsed.messageId ? fingerprint(parsed.messageId) : null;
    const context = {
      messageKey,
      bytes: request.raw.length,
      recipients: request.envelope.rcptTo.length,
      recipientDomains: domainsOf(request.envelope.rcptTo),
      senderDomain: domainsOf([request.envelope.mailFrom])[0] ?? 'unknown',
    };

    if (messageKey) {
      const state = this.deps.idempotency.inspect(messageKey);
      if (state.state === 'accepted') {
        this.stats.deduplicated += 1;
        logger.info('mail.duplicate_suppressed', context);
        return { code: 250, text: `Ok: duplicate suppressed, already queued as ${singleLine(state.messageId, 120)}` };
      }
      if (state.state === 'in-flight') {
        this.stats.rejectedTemporary += 1;
        logger.warn('mail.duplicate_in_flight', context);
        return { code: 451, text: 'Temporary failure: an identical message is still being delivered' };
      }
      this.deps.idempotency.reserve(messageKey);
    }

    try {
      const payload = buildBrevoPayload(parsed, request.envelope, { defaultTags: this.config.brevo.defaultTags });
      const { verdict, attempts } = await this.deps.client.send(payload, context);

      if (verdict.kind === 'accepted') {
        if (messageKey) this.deps.idempotency.commit(messageKey, verdict.messageId);
        this.stats.accepted += 1;
        logger.info('mail.accepted', {
          ...context,
          attempts,
          attachments: payload.attachment?.length ?? 0,
          brevoMessageIdHash: fingerprint(verdict.messageId),
        });
        return { code: 250, text: `Ok: queued as ${singleLine(verdict.messageId, 120)}` };
      }

      if (messageKey) this.deps.idempotency.release(messageKey);
      if (verdict.smtpCode >= 500) this.stats.rejectedPermanent += 1;
      else this.stats.rejectedTemporary += 1;

      const event = verdict.smtpCode >= 500 ? 'mail.rejected_permanent' : 'mail.rejected_temporary';
      const fields = { ...context, attempts, reason: verdict.reason, smtpCode: verdict.smtpCode };
      if (verdict.severity === 'error') logger.error(event, fields);
      else logger.warn(event, fields);

      const prefix = verdict.smtpCode >= 500 ? 'Error' : 'Temporary failure';
      return { code: verdict.smtpCode, text: `${prefix}: ${verdict.detail}` };
    } catch (error) {
      if (messageKey) this.deps.idempotency.release(messageKey);
      if (error instanceof MappingError) {
        this.stats.rejectedPermanent += 1;
        logger.warn('mail.rejected_permanent', { ...context, reason: error.reason, smtpCode: 550 });
        return { code: 550, text: `Error: ${singleLine(error.message)}` };
      }
      this.stats.rejectedTemporary += 1;
      logger.error('mail.delivery_failed', { ...context, reason: (error as Error).name, smtpCode: 451 });
      return { code: 451, text: 'Temporary failure: the gateway could not deliver the message' };
    }
  }
}
