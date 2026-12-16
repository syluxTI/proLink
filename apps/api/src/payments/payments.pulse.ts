import { Injectable, Logger, Module } from '@nestjs/common';

export type SweepRequest = (reason: string) => Promise<void>;

@Injectable()
export class PaymentsPulse {
  private readonly logger = new Logger(PaymentsPulse.name);
  private handler: SweepRequest | null = null;

  register(handler: SweepRequest): void {
    this.handler = handler;
  }

  get armed(): boolean {
    return this.handler !== null;
  }

  async ping(reason: string, timeoutMs = 0): Promise<void> {
    const handler = this.handler;
    if (!handler) return;
    const task = handler(reason).catch((error: Error) => {
      this.logger.debug(`Sweep requested by ${reason} failed: ${error.message}`);
    });
    if (timeoutMs <= 0) {
      await task;
      return;
    }
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      task,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
        timer.unref();
      }),
    ]);
    if (timer) clearTimeout(timer);
  }
}

@Module({
  providers: [PaymentsPulse],
  exports: [PaymentsPulse],
})
export class PaymentsPulseModule {}
