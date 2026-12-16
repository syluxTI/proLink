import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BillingService } from '../billing/billing.service.js';
import { payerKey } from '../billing/payer-name.js';
import { GmailClient, type MailMessage } from './gmail.client.js';
import { PaymentsPulse } from './payments.pulse.js';
import { parseNubankEmail } from './nubank.parser.js';
import type { Order, Payment } from '../generated/prisma/client.js';

export interface SyncReport {
  checked: number;
  stored: number;
  matched: number;
  expired: number;
  skipped: string[];
}

export interface SyncOptions {
  lookbackMs?: number;
}

const ORDER_GRACE_MS = 120_000;
const FAST_MODE_TAIL_MS = 15_000;
const BOOT_DELAY_MS = 2_000;

@Injectable()
export class PaymentsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PaymentsService.name);
  private timer: NodeJS.Timeout | null = null;
  private inflight: Promise<SyncReport> | null = null;
  private lastSweepEndedAt = 0;
  private fastUntil = 0;
  private stopped = false;

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly prisma: PrismaService,
    private readonly gmail: GmailClient,
    private readonly billing: BillingService,
    private readonly pulse: PaymentsPulse,
  ) {}

  onModuleInit(): void {
    this.pulse.register((reason) => this.onDemand(reason));
    if (!this.env.payments.enabled) {
      this.logger.warn('Payment watcher disabled: Gmail OAuth credentials are not configured');
      return;
    }
    const { fastPollMs, pollIntervalSec, sender } = this.env.payments;
    this.logger.log(`Watching ${sender} every ${fastPollMs}ms while an order is open, every ${pollIntervalSec}s when idle`);
    this.rearm(BOOT_DELAY_MS);
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  async sync(options: SyncOptions = {}): Promise<SyncReport> {
    if (this.inflight) return this.inflight;
    const run = this.runSync(options).finally(() => {
      this.lastSweepEndedAt = Date.now();
      this.inflight = null;
    });
    this.inflight = run;
    return run;
  }

  private rearm(delayMs: number): void {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.tick(), delayMs);
    this.timer.unref();
  }

  private async onDemand(reason: string): Promise<void> {
    this.fastUntil = Date.now() + FAST_MODE_TAIL_MS;
    try {
      await this.sweep(reason, true);
    } finally {
      if (this.env.payments.enabled) this.rearm(this.env.payments.fastPollMs);
    }
  }

  private async tick(): Promise<void> {
    let fast = false;
    try {
      const open = await this.openOrders();
      if (open > 0) this.fastUntil = Date.now() + FAST_MODE_TAIL_MS;
      fast = open > 0 || Date.now() < this.fastUntil;
      await this.sweep(fast ? 'watcher-fast' : 'watcher-idle', fast);
    } catch (error) {
      this.logger.warn(`Payment sync failed: ${(error as Error).message}`);
    } finally {
      this.rearm(fast ? this.env.payments.fastPollMs : this.env.payments.pollIntervalSec * 1000);
    }
  }

  private async openOrders(): Promise<number> {
    return this.prisma.order.count({ where: { status: 'AWAITING_PAYMENT', expiresAt: { gt: new Date() } } });
  }

  private async sweep(reason: string, fast: boolean): Promise<void> {
    if (this.inflight) {
      await this.inflight;
      return;
    }
    if (Date.now() - this.lastSweepEndedAt < this.env.payments.minSweepGapMs) return;
    const report = await this.sync(fast ? { lookbackMs: this.env.payments.fastLookbackMinutes * 60_000 } : {});
    if (report.stored > 0 || report.matched > 0 || report.expired > 0) {
      this.logger.log(
        `Sync (${reason}): ${report.stored} new e-mail(s), ${report.matched} matched, ${report.expired} order(s) expired`,
      );
    }
  }

  private async runSync(options: SyncOptions): Promise<SyncReport> {
    const report: SyncReport = { checked: 0, stored: 0, matched: 0, expired: 0, skipped: [] };
    report.expired = await this.expireStaleOrders();
    if (!this.env.payments.enabled) {
      report.skipped.push('Gmail credentials are not configured');
      return report;
    }
    const lookbackMs = options.lookbackMs ?? this.env.payments.lookbackHours * 3_600_000;
    const ids = await this.gmail.listSince(this.env.payments.sender, new Date(Date.now() - lookbackMs));
    report.checked = ids.length;
    if (ids.length === 0) return report;

    const known = await this.prisma.payment.findMany({
      where: { messageId: { in: ids } },
      select: { messageId: true },
    });
    const seen = new Set(known.map((p) => p.messageId));
    const fresh = ids.filter((id) => !seen.has(id));
    if (fresh.length === 0) return report;

    const fetched = await Promise.all(
      fresh.map((id) =>
        this.gmail.fetchMessage(id).catch((error: Error) => {
          this.logger.warn(`Could not read message ${id}: ${error.message}`);
          return null;
        }),
      ),
    );
    const messages = fetched
      .filter((message): message is MailMessage => message !== null)
      .sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());

    for (const message of messages) {
      const payment = await this.ingest(message);
      if (!payment) continue;
      report.stored += 1;
      if (await this.match(payment)) report.matched += 1;
    }
    return report;
  }

  private async ingest(message: MailMessage): Promise<Payment | null> {
    const parsed = parseNubankEmail(message.subject, message.body);
    try {
      return await this.prisma.payment.create({
        data: {
          messageId: message.id,
          threadId: message.threadId,
          receivedAt: message.receivedAt,
          subject: message.subject.slice(0, 300) || null,
          kind: parsed.kind,
          amountCents: parsed.amountCents,
          payerName: parsed.payerName,
          payerKey: parsed.payerName ? payerKey(parsed.payerName) : null,
          payerDocument: parsed.payerDocument,
          excerpt: parsed.excerpt,
        },
      });
    } catch {
      return null;
    }
  }

  private async match(payment: Payment): Promise<boolean> {
    if (payment.kind !== 'CREDIT' || payment.amountCents === null) return false;

    const candidates = await this.prisma.order.findMany({
      where: {
        status: 'AWAITING_PAYMENT',
        amountCents: payment.amountCents,
        expiresAt: { gte: payment.receivedAt },
        createdAt: { lte: new Date(payment.receivedAt.getTime() + ORDER_GRACE_MS) },
      },
      orderBy: { createdAt: 'asc' },
    });
    if (candidates.length === 0) return false;

    const picked = this.pick(candidates, payment);
    if (!picked) return false;

    await this.prisma.payment.update({
      where: { id: payment.id },
      data: { orderId: picked.order.id, matchScore: picked.score },
    });
    await this.billing.activate(picked.order, payment);
    return true;
  }

  private pick(candidates: Order[], payment: Payment): { order: Order; score: number } | null {
    const ranked = [...candidates].sort(
      (a, b) => Math.abs(a.createdAt.getTime() - payment.receivedAt.getTime()) - Math.abs(b.createdAt.getTime() - payment.receivedAt.getTime()),
    );
    const closest = ranked[0];
    if (!closest) return null;
    if (ranked.length > 1) {
      this.logger.warn(
        `Payment ${payment.messageId} of ${payment.amountCents} cents fits ${ranked.length} open order(s) in the same ` +
          `${this.env.payments.matchWindowMinutes}min window; releasing ${closest.reference} by timing alone — this can be a false positive`,
      );
    }
    if (payment.payerName && payerKey(payment.payerName) !== closest.payerKey) {
      this.logger.warn(
        `Payment ${payment.messageId} came from "${payment.payerName}" but order ${closest.reference} declared ` +
          `"${closest.payerName}"; released anyway because matching is timing-only`,
      );
    }
    return { order: closest, score: 0 };
  }

  private async expireStaleOrders(): Promise<number> {
    const result = await this.prisma.order.updateMany({
      where: { status: 'AWAITING_PAYMENT', expiresAt: { lt: new Date() } },
      data: { status: 'EXPIRED' },
    });
    return result.count;
  }
}
