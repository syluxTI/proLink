import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service.js';
import { RendersService } from '../renders/renders.service.js';
import { StorageService } from '../storage/storage.types.js';
import { TrailerCapturer } from './capture.js';
import { releaseRenderLease } from './render-lease.js';
import type { RenderJob, RenderQueuePort, RenderResult } from './render-queue.js';
import { RenderPipeline } from './render.pipeline.js';
import { renderScratchDir, sweepRenderScratch } from './scratch.js';
import { loadWorkerConfig } from './worker.config.js';
import { WorkerModule } from './worker.module.js';
import { WorkerRunner } from './worker.runner.js';

async function bootstrap(): Promise<void> {
  const logger = new Logger('RenderWorker');
  const config = loadWorkerConfig();
  const signals: NodeJS.Signals[] = ['SIGTERM', 'SIGINT'];
  let stop: ((signal: string) => void) | null = null;
  let pending: string | null = null;
  for (const signal of signals) {
    process.on(signal, () => {
      if (stop) stop(signal);
      else pending = signal;
    });
  }

  logger.log(
    `Limites do container: ${config.cpuLimit.toFixed(2)} vCPU, ${config.memoryLimitMb ?? 'sem teto de'} MB de RAM, ` +
      `ffmpeg com ${config.encodeThreads} thread(s) de encode`,
  );

  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: false });
  const prisma = app.get(PrismaService, { strict: false });
  const renders = app.get(RendersService, { strict: false });
  const storage = app.get(StorageService, { strict: false });
  const queue: RenderQueuePort = {
    claim: (workerId: string): Promise<RenderJob | null> => renders.claim(workerId),
    complete: (id: string, result: RenderResult): Promise<unknown> => renders.complete(id, result),
    fail: (id: string, error: string): Promise<unknown> => renders.fail(id, error),
    release: (id: string, workerId: string): Promise<boolean> => releaseRenderLease(prisma, id, workerId),
  };
  const capturer = new TrailerCapturer(config);
  const pipeline = new RenderPipeline(config, capturer, prisma, storage);
  logger.log(`Artefatos de render vao para o driver "${storage.driver}"`);
  const swept = await sweepRenderScratch(renderScratchDir(config), storage.driver);
  if (swept > 0) logger.warn(`Limpei ${swept} pasta(s) de render que sobraram do processo anterior`);
  const runner = new WorkerRunner(config, queue, pipeline);

  let shuttingDown = false;
  stop = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.log(`${signal} recebido: terminando o job atual e saindo`);
    runner.stop();
    const guard = setTimeout(() => {
      logger.error(`O worker nao parou em ${config.shutdownGraceMs}ms e sera morto`);
      process.exit(1);
    }, config.shutdownGraceMs);
    guard.unref();
  };
  if (pending) stop(pending);

  try {
    await runner.run();
  } finally {
    await capturer.close();
    await app.close();
  }
}

await bootstrap();
