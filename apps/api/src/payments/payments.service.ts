import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BillingService } from '../billing/billing.service.js';
import { payerKey, payerNameScore } from '../billing/payer-name.js';
import { GmailClient } from './gmail.client.js';
import { parseNubankEmail } from './nubank.parser.js';
import type { Order, Payment } from '../generated/prisma/client.js';

export interface SyncReport {
  checked: number;
  stored: number;
  matched: number;
  expired: number;
  skipped: string[];
}

const ORDER_GRACE_MS = 120_000;

@Injectable()
export class PaymentsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PaymentsService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly prisma: PrismaService,
    private readonly gmail: GmailClient,
    private readonly billing: BillingService,
  ) {}

  onModuleInit(): void {
    if (!this.env.payments.enabled) {
      this.logger.warn('Payment watcher disabled: Gmail OAuth credentials are not configured');
      return;
    }
    const intervalMs = this.env.payments.pollIntervalSec * 1000;
    this.logger.log(`Watching ${this.env.payments.sender} every ${this.env.payments.pollIntervalSec}s`);
    this.timer = setInterval(() => void this.tick(), intervalMs);
    this.timer.unref();
    setTimeout(() => void this.tick(), 10_000).unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    try {
      const report = await this.sync();
      if (report.stored > 0 || report.matched > 0) {
        this.logger.log(`Sync: ${report.stored} new e-mail(s), ${report.matched} matched, ${report.expired} order(s) expired`);
      }
    } catch (error) {
      this.logger.warn(`Payment sync failed: ${(error as Error).message}`);
    }
  }

  async sync(): Promise<SyncReport> {
    const report: SyncReport = { checked: 0, stored: 0, matched: 0, expired: 0, skipped: [] };
    if (this.running) {
      report.skipped.push('a sync was already running');
      return report;
    }
    this.running = true;
    try {
      report.expired = await this.expireStaleOrders();
      if (!this.env.payments.enabled) {
        report.skipped.push('Gmail credentials are not configured');
        return report;
      }
      const since = new Date(Date.now() - this.env.payments.lookbackHours * 3_600_000);
      const ids = await this.gmail.listSince(this.env.payments.sender, since);
      report.checked = ids.length;
      if (ids.length === 0) return report;

      const known = await this.prisma.payment.findMany({
        where: { messageId: { in: ids } },
        select: { messageId: true },
      });
      const seen = new Set(known.map((p) => p.messageId));

      for (const id of ids) {
        if (seen.has(id)) continue;
        const payment = await this.ingest(id);
        if (!payment) continue;
        report.stored += 1;
        if (await this.match(payment)) report.matched += 1;
      }
      return report;
    } finally {
      this.running = false;
    }
  }

  private async ingest(messageId: string): Promise<Payment | null> {
    const message = await this.gmail.fetchMessage(messageId);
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
    if (!picked) {
      this.logger.warn(
        `Payment ${payment.messageId} of ${payment.amountCents} cents did not match any of ${candidates.length} open order(s)`,
      );
      return false;
    }

    await this.prisma.payment.update({
      where: { id: payment.id },
      data: { orderId: picked.order.id, matchScore: picked.score },
    });
    await this.billing.activate(picked.order, payment);
    return true;
  }

  private pick(candidates: Order[], payment: Payment): { order: Order; score: number } | null {
    if (payment.payerName) {
      const ranked = candidates
        .map((order) => ({ order, score: payerNameScore(order.payerName, payment.payerName as string) }))
        .filter((entry) => entry.score >= this.env.payments.minNameScore)
        .sort((a, b) => b.score - a.score);
      if (ranked.length > 0 && (ranked.length === 1 || ranked[0].score > ranked[1].score)) return ranked[0];
      return null;
    }
    if (this.env.payments.requireName || candidates.length !== 1) return null;
    this.logger.warn(`Payment ${payment.messageId} had no readable payer name; matched the single open order by amount`);
    return { order: candidates[0], score: 0 };
  }

  private async expireStaleOrders(): Promise<number> {
    const result = await this.prisma.order.updateMany({
      where: { status: 'AWAITING_PAYMENT', expiresAt: { lt: new Date() } },
      data: { status: 'EXPIRED' },
    });
    return result.count;
  }
}
