import { Logger } from '@nestjs/common';
import type { RenderJob, RenderQueuePort } from './render-queue.js';
import type { RenderPipeline } from './render.pipeline.js';
import type { WorkerConfig } from './worker.config.js';

type StopReason = 'shutdown' | 'timeout';

export class WorkerRunner {
  private readonly logger = new Logger(WorkerRunner.name);
  private stopping = false;
  private wake: (() => void) | null = null;
  private inflight: { controller: AbortController; reason: StopReason | null } | null = null;

  constructor(
    private readonly config: WorkerConfig,
    private readonly queue: RenderQueuePort,
    private readonly pipeline: RenderPipeline,
  ) {}

  get idle(): boolean {
    return this.inflight === null;
  }

  async run(): Promise<void> {
    this.logger.log(
      `Worker ${this.config.workerId} ligado em ${this.config.renderUrl} a ${this.config.fps}fps, saida em ${this.config.uploadsDir}/${this.config.outputSubdir}`,
    );
    while (!this.stopping) {
      let job: RenderJob | null = null;
      try {
        job = await this.queue.claim(this.config.workerId);
      } catch (error) {
        this.logger.error(`Nao consegui pegar job na fila: ${(error as Error).message}`);
        await this.sleep();
        continue;
      }
      if (!job) {
        await this.sleep();
        continue;
      }
      await this.handle(job);
    }
    this.logger.log(`Worker ${this.config.workerId} encerrado`);
  }

  stop(): void {
    if (this.stopping) return;
    this.stopping = true;
    if (this.inflight) {
      this.inflight.reason = 'shutdown';
      this.inflight.controller.abort();
    }
    this.wake?.();
  }

  private async sleep(): Promise<void> {
    if (this.stopping) return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        this.wake = null;
        resolve();
      }, this.config.pollIntervalMs);
      this.wake = () => {
        clearTimeout(timer);
        this.wake = null;
        resolve();
      };
    });
  }

  private async handle(job: RenderJob): Promise<void> {
    const inflight: { controller: AbortController; reason: StopReason | null } = {
      controller: new AbortController(),
      reason: null,
    };
    this.inflight = inflight;
    const timer = setTimeout(() => {
      inflight.reason = 'timeout';
      inflight.controller.abort();
    }, this.config.jobTimeoutMs);
    const startedAt = Date.now();
    this.logger.log(`Render ${job.id} (${job.format}, ${job.targetDurationMs}ms) pego na tentativa ${job.attempts}`);
    try {
      const artifacts = await this.pipeline.run(job, inflight.controller.signal);
      if (inflight.controller.signal.aborted) {
        throw new Error(this.abortMessage(inflight.reason));
      }
      await this.queue.complete(job.id, artifacts);
      this.logger.log(
        `Render ${job.id} pronto em ${Date.now() - startedAt}ms: ${artifacts.width}x${artifacts.height}, ` +
          `${artifacts.durationMs}ms, ${artifacts.bytes} bytes, meta=${artifacts.metaFilePath}, ` +
          `youtube=${artifacts.youtubeFilePath}, thumb=${artifacts.thumbnailPath}`,
      );
    } catch (error) {
      const message = inflight.reason ? this.abortMessage(inflight.reason) : (error as Error).message;
      if (inflight.reason === 'shutdown' && (await this.release(job))) {
        this.logger.warn(`Render ${job.id} devolvido para a fila sem queimar a tentativa ${job.attempts}: ${message}`);
      } else {
        this.logger.error(`Render ${job.id} falhou na tentativa ${job.attempts}: ${message}`);
        await this.queue
          .fail(job.id, message.slice(0, 1000))
          .catch((failure: Error) =>
            this.logger.error(
              `Render ${job.id} ficou preso em RENDERING: nao consegui marcar a falha (${failure.message})`,
            ),
          );
      }
    } finally {
      clearTimeout(timer);
      this.inflight = null;
    }
  }

  private async release(job: RenderJob): Promise<boolean> {
    if (!this.queue.release) return false;
    try {
      return await this.queue.release(job.id, this.config.workerId);
    } catch (error) {
      this.logger.error(`Render ${job.id} nao teve o lease liberado: ${(error as Error).message}`);
      return false;
    }
  }

  private abortMessage(reason: StopReason | null): string {
    if (reason === 'timeout') return `Render passou de ${this.config.jobTimeoutMs}ms e foi abortado`;
    return 'Worker recebeu SIGTERM no meio do render e devolveu o job para a fila';
  }
}
