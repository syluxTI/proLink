import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service.js';
import { RendersService } from '../renders/renders.service.js';
import { StorageService } from '../storage/storage.types.js';
import { TrailerCapturer } from './capture.js';
import type { RenderQueuePort } from './render-queue.js';
import { RenderPipeline } from './render.pipeline.js';
import { loadWorkerConfig } from './worker.config.js';
import { WorkerModule } from './worker.module.js';
import { WorkerRunner } from './worker.runner.js';

async function bootstrap(): Promise<void> {
  const logger = new Logger('RenderWorker');
  const config = loadWorkerConfig();
  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: false });
  const prisma = app.get(PrismaService, { strict: false });
  const queue: RenderQueuePort = app.get(RendersService, { strict: false });
  const storage = app.get(StorageService, { strict: false });
  const capturer = new TrailerCapturer(config);
  const pipeline = new RenderPipeline(config, capturer, prisma, storage);
  logger.log(`Artefatos de render vao para o driver "${storage.driver}"`);
  const runner = new WorkerRunner(config, queue, pipeline);

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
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

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  try {
    await runner.run();
  } finally {
    await capturer.close();
    await app.close();
  }
}

await bootstrap();
