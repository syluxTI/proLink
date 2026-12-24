import { BrevoClient } from './brevo-client.js';
import { loadConfig } from './config.js';
import { DeliveryService } from './delivery.js';
import { createHealthServer } from './health.js';
import { IdempotencyStore } from './idempotency.js';
import { createLogger } from './logger.js';
import { createSmtpServer } from './smtp.js';

async function bootstrap(): Promise<void> {
  const config = loadConfig(process.env);
  const logger = createLogger({
    level: config.logLevel,
    secrets: [config.brevo.apiKey, config.smtp.authPassword],
  });

  const client = new BrevoClient(config.brevo, { logger });
  const idempotency = new IdempotencyStore(config.idempotency);
  const delivery = new DeliveryService(config, { logger, client, idempotency });

  let smtpListening = false;
  const smtp = createSmtpServer(config, { logger, delivery });
  const health = createHealthServer(config, { logger, delivery, state: { smtpListening: () => smtpListening } });

  await new Promise<void>((resolve) => {
    smtp.listen(config.smtp.port, config.smtp.host, () => {
      smtpListening = true;
      resolve();
    });
  });
  await new Promise<void>((resolve) => {
    health.listen(config.health.port, config.health.host, () => resolve());
  });

  logger.info('gateway.started', {
    smtpPort: config.smtp.port,
    smtpBind: config.smtp.host,
    healthPort: config.health.port,
    starttls: config.smtp.starttls,
    maxBytes: config.smtp.maxBytes,
    allowedSenderDomains: config.smtp.allowedSenderDomains,
  });

  let closing = false;
  const shutdown = (signal: string) => {
    if (closing) return;
    closing = true;
    smtpListening = false;
    logger.info('gateway.stopping', { signal });
    const timer = setTimeout(() => process.exit(0), 15000);
    timer.unref();
    smtp.close(() => {
      health.close(() => {
        logger.info('gateway.stopped', { signal });
        clearTimeout(timer);
        process.exit(0);
      });
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => {
    logger.error('gateway.unhandled_rejection', { reason: reason instanceof Error ? reason.name : 'unknown' });
  });
}

bootstrap().catch((error: Error) => {
  process.stdout.write(
    `${JSON.stringify({ ts: new Date().toISOString(), level: 'error', service: 'mail-gateway', msg: 'gateway.boot_failed', detail: error.message })}\n`,
  );
  process.exit(1);
});
