import { createHash, timingSafeEqual } from 'node:crypto';
import {
  SMTPServer,
  type SMTPServerAddress,
  type SMTPServerAuthentication,
  type SMTPServerDataStream,
  type SMTPServerOptions,
  type SMTPServerSession,
} from 'smtp-server';
import type { GatewayConfig } from './config.js';
import type { DeliveryService } from './delivery.js';
import type { Logger } from './logger.js';
import { isPrivateRemote } from './net-guard.js';
import { fingerprint } from './privacy.js';
import { RateLimiter } from './rate-limit.js';

const ADDRESS_PATTERN = /^[^\s@",;:<>\\]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i;

function replyError(code: number, message: string): Error & { responseCode?: number } {
  const error: Error & { responseCode?: number } = new Error(message);
  error.responseCode = code;
  return error;
}

export function constantTimeEquals(left: string, right: string): boolean {
  const leftDigest = createHash('sha256').update(left, 'utf8').digest();
  const rightDigest = createHash('sha256').update(right, 'utf8').digest();
  return timingSafeEqual(leftDigest, rightDigest) && left.length === right.length;
}

export function isAllowedSender(address: string, config: GatewayConfig['smtp']): boolean {
  const normalized = address.trim().toLowerCase();
  if (!normalized || !ADDRESS_PATTERN.test(normalized)) return false;
  if (config.allowedSenders.includes(normalized)) return true;
  const at = normalized.lastIndexOf('@');
  if (at === -1) return false;
  const domain = normalized.slice(at + 1);
  return config.allowedSenderDomains.includes(domain);
}

export interface SmtpGatewayDeps {
  logger: Logger;
  delivery: DeliveryService;
  now?: () => number;
}

export function createSmtpServer(config: GatewayConfig, deps: SmtpGatewayDeps): SMTPServer {
  const { logger, delivery } = deps;
  const connectionLimiter = new RateLimiter({
    windowMs: config.rateLimit.windowMs,
    max: config.rateLimit.maxConnections,
    ...(deps.now ? { now: deps.now } : {}),
  });
  const messageLimiter = new RateLimiter({
    windowMs: config.rateLimit.windowMs,
    max: config.rateLimit.maxMessages,
    ...(deps.now ? { now: deps.now } : {}),
  });

  const options: SMTPServerOptions = {
    name: config.smtp.hostname,
    banner: config.smtp.banner,
    secure: false,
    authMethods: ['PLAIN', 'LOGIN'],
    allowInsecureAuth: true,
    authOptional: false,
    size: config.smtp.maxBytes,
    rejectOversized: true,
    maxClients: config.smtp.maxClients,
    maxRecipients: config.smtp.maxRecipients,
    socketTimeout: config.smtp.socketTimeoutMs,
    closeTimeout: 5000,
    disabledCommands: config.smtp.starttls ? [] : ['STARTTLS'],
    hideSTARTTLS: !config.smtp.starttls,
    logger: false,

    onConnect(session: SMTPServerSession, callback) {
      const remote = session.remoteAddress ?? '';
      if (!config.smtp.allowPublicRemotes && !isPrivateRemote(remote)) {
        logger.warn('smtp.remote_rejected', { cid: session.id, remoteHash: fingerprint(remote) });
        return callback(replyError(554, 'Error: this gateway only accepts private network clients'));
      }
      if (!connectionLimiter.consume(remote)) {
        logger.warn('smtp.connection_rate_limited', { cid: session.id, remoteHash: fingerprint(remote) });
        return callback(replyError(421, 'Error: too many connections, try again later'));
      }
      logger.debug('smtp.connected', { cid: session.id });
      return callback();
    },

    onAuth(auth: SMTPServerAuthentication, session: SMTPServerSession, callback) {
      const username = auth.username ?? '';
      const password = auth.password ?? '';
      const userOk = constantTimeEquals(username, config.smtp.authUser);
      const passOk = constantTimeEquals(password, config.smtp.authPassword);
      if (!userOk || !passOk) {
        logger.warn('smtp.auth_failed', { cid: session.id, method: auth.method });
        return callback(replyError(535, 'Error: authentication credentials invalid'));
      }
      logger.debug('smtp.authenticated', { cid: session.id, method: auth.method });
      return callback(null, { user: config.smtp.authUser });
    },

    onMailFrom(address: SMTPServerAddress, session: SMTPServerSession, callback) {
      if (!isAllowedSender(address.address, config.smtp)) {
        logger.warn('smtp.sender_rejected', { cid: session.id, senderHash: fingerprint(address.address) });
        return callback(replyError(550, 'Error: sender address is not allowed on this gateway'));
      }
      if (!messageLimiter.consume(session.remoteAddress ?? 'unknown')) {
        logger.warn('smtp.message_rate_limited', { cid: session.id });
        return callback(replyError(451, 'Error: message rate limit reached, try again later'));
      }
      return callback();
    },

    onRcptTo(address: SMTPServerAddress, session: SMTPServerSession, callback) {
      if (!ADDRESS_PATTERN.test(address.address.trim())) {
        logger.warn('smtp.recipient_rejected', { cid: session.id });
        return callback(replyError(550, 'Error: recipient address is not a valid mailbox'));
      }
      return callback();
    },

    onData(stream: SMTPServerDataStream, session: SMTPServerSession, callback) {
      const chunks: Buffer[] = [];
      let bytes = 0;
      let overflow = false;

      stream.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > config.smtp.maxBytes) {
          overflow = true;
          return;
        }
        chunks.push(chunk);
      });

      stream.on('error', (error: Error) => {
        logger.warn('smtp.stream_error', { cid: session.id, reason: error.name });
        callback(replyError(451, 'Temporary failure: the message stream was interrupted'));
      });

      stream.on('end', () => {
        if (overflow || stream.sizeExceeded) {
          logger.warn('smtp.message_too_big', { cid: session.id, bytes });
          callback(replyError(552, `Error: message exceeds fixed maximum message size ${config.smtp.maxBytes}`));
          return;
        }
        void delivery
          .deliver({
            raw: Buffer.concat(chunks),
            connectionId: session.id,
            envelope: {
              mailFrom: session.envelope.mailFrom ? session.envelope.mailFrom.address : '',
              rcptTo: session.envelope.rcptTo.map((item) => item.address),
            },
          })
          .then((reply) => {
            if (reply.code === 250) return callback(null, reply.text);
            return callback(replyError(reply.code, reply.text));
          })
          .catch((error: Error) => {
            logger.error('smtp.handler_failed', { cid: session.id, reason: error.name });
            callback(replyError(451, 'Temporary failure: the gateway could not process the message'));
          });
      });
    },
  };

  if (config.smtp.starttls && config.smtp.tlsKeyPem && config.smtp.tlsCertPem) {
    options.key = config.smtp.tlsKeyPem;
    options.cert = config.smtp.tlsCertPem;
  }

  const server = new SMTPServer(options);
  server.on('error', (error: Error) => {
    logger.error('smtp.server_error', { reason: error.name, detail: error.message });
  });
  return server;
}
