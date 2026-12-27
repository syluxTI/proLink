import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { BillingService, SUBSCRIPTION_SWEEP_LIMIT } from './billing.service.js';
import { TRIAL_END_MAIL_BATCH, TrialEndMailService, type TrialEndMailReport } from './trial-end-mail.service.js';

export const SUBSCRIPTION_SWEEP_BOOT_DELAY_MS = 30_000;
export const SUBSCRIPTION_SWEEP_TICK_MS = 900_000;

export interface SubscriptionSweepReport {
  expired: number;
  mail: TrialEndMailReport;
}

@Injectable()
export class SubscriptionSweepService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SubscriptionSweepService.name);
  private timer: NodeJS.Timeout | null = null;
  private inflight: Promise<SubscriptionSweepReport> | null = null;
  private stopped = false;

  constructor(
    private readonly billing: BillingService,
    private readonly trialEndMail: TrialEndMailService,
  ) {}

  onModuleInit(): void {
    this.rearm(SUBSCRIPTION_SWEEP_BOOT_DELAY_MS);
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private rearm(delayMs: number): void {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.tick(), delayMs);
    this.timer.unref();
  }

  private async tick(): Promise<void> {
    try {
      if (this.inflight) {
        await this.inflight;
        return;
      }
      const run = this.sweep().finally(() => {
        this.inflight = null;
      });
      this.inflight = run;
      const report = await run;
      if (report.expired > 0) this.logger.log(`Expirei ${report.expired} assinatura(s) cujo periodo terminou`);
    } catch (error) {
      this.logger.warn(`Varredura de assinaturas vencidas falhou: ${(error as Error).message}`);
    } finally {
      this.rearm(SUBSCRIPTION_SWEEP_TICK_MS);
    }
  }

  async sweep(
    now = new Date(),
    limit = SUBSCRIPTION_SWEEP_LIMIT,
    mailLimit = TRIAL_END_MAIL_BATCH,
  ): Promise<SubscriptionSweepReport> {
    const expired = await this.billing.expireDueSubscriptions(now, limit);
    const mail = await this.trialEndMail.run(mailLimit);
    return { expired, mail };
  }
}
