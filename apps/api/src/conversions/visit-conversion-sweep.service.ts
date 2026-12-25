import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { UPLOAD_BATCH_LIMIT, VisitConversionsService, type VisitUploadReport } from './visit-conversions.service.js';

export const SWEEP_BOOT_DELAY_MS = 60_000;
export const SWEEP_TICK_MS = 600_000;
export const SWEEP_MAX_BATCHES = 3;
export const SWEEP_LIMIT = UPLOAD_BATCH_LIMIT * SWEEP_MAX_BATCHES;

@Injectable()
export class VisitConversionSweepService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(VisitConversionSweepService.name);
  private timer: NodeJS.Timeout | null = null;
  private inflight: Promise<VisitUploadReport> | null = null;
  private stopped = false;

  constructor(private readonly conversions: VisitConversionsService) {}

  onModuleInit(): void {
    if (!this.conversions.configured) {
      this.logger.warn('Google Ads sem credenciais ou sem conversao de visita: a varredura de visitas de anuncio ficou desligada');
      return;
    }
    this.rearm(SWEEP_BOOT_DELAY_MS);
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
      await run;
    } catch (error) {
      this.logger.warn(`Varredura de visitas de anuncio falhou: ${(error as Error).message}`);
    } finally {
      this.rearm(SWEEP_TICK_MS);
    }
  }

  sweep(now = new Date(), limit = SWEEP_LIMIT): Promise<VisitUploadReport> {
    return this.conversions.uploadPending(now, limit);
  }
}
