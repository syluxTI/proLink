import { createServer, type Server } from 'node:http';
import type { GatewayConfig } from './config.js';
import type { DeliveryService } from './delivery.js';
import type { Logger } from './logger.js';

export interface HealthState {
  smtpListening: () => boolean;
}

export function createHealthServer(
  config: GatewayConfig,
  deps: { logger: Logger; delivery: DeliveryService; state: HealthState },
): Server {
  const startedAt = Date.now();

  const server = createServer((request, response) => {
    const path = (request.url ?? '/').split('?')[0];
    if (request.method !== 'GET' || (path !== '/health' && path !== '/')) {
      response.writeHead(404, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ status: 'not_found' }));
      return;
    }
    const listening = deps.state.smtpListening();
    const body = {
      status: listening ? 'ok' : 'degraded',
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      smtp: { listening, port: config.smtp.port, bind: config.smtp.host },
      delivery: deps.delivery.snapshot(),
    };
    response.writeHead(listening ? 200 : 503, { 'content-type': 'application/json' });
    response.end(JSON.stringify(body));
  });

  server.on('error', (error: Error) => {
    deps.logger.error('health.server_error', { reason: error.name, detail: error.message });
  });

  return server;
}
