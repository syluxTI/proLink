import { simpleParser } from 'mailparser';
import { describe, expect, it } from 'vitest';
import { classifyBrevoResponse, transportFailure } from '../src/brevo-classify.js';
import { loadConfig } from '../src/config.js';
import { IdempotencyStore } from '../src/idempotency.js';
import { createLogger } from '../src/logger.js';
import { MappingError, buildBrevoPayload } from '../src/mapping.js';
import { isPrivateRemote } from '../src/net-guard.js';
import { constantTimeEquals, isAllowedSender } from '../src/smtp.js';
import { BASE_ENV, buildMessage } from './helpers/harness.js';

describe('net guard', () => {
  it('accepts private network remotes', () => {
    for (const address of [
      '::1',
      'fd12:3456:789a::1',
      'fdaa:0:1234::2',
      'fe80::1%eth0',
      '127.0.0.1',
      '::ffff:127.0.0.1',
      '10.0.0.5',
      '172.16.9.1',
      '192.168.1.20',
      '100.64.0.1',
    ]) {
      expect(isPrivateRemote(address), address).toBe(true);
    }
  });

  it('refuses public and malformed remotes', () => {
    for (const address of ['2800:3f0:4001::200e', '8.8.8.8', '203.0.113.9', 'not-an-ip', '', undefined]) {
      expect(isPrivateRemote(address), String(address)).toBe(false);
    }
  });
});

describe('credentials', () => {
  it('compares credentials without leaking the length', () => {
    expect(constantTimeEquals('secret', 'secret')).toBe(true);
    expect(constantTimeEquals('secret', 'secretx')).toBe(false);
    expect(constantTimeEquals('secret', '')).toBe(false);
  });

  it('allows only configured senders', () => {
    const config = loadConfig({ ...BASE_ENV, ALLOWED_SENDERS: 'relay@partner.example' }).smtp;
    expect(isAllowedSender('no-reply@sylux.com.br', config)).toBe(true);
    expect(isAllowedSender('NO-REPLY@Sylux.com.BR', config)).toBe(true);
    expect(isAllowedSender('relay@partner.example', config)).toBe(true);
    expect(isAllowedSender('someone@gmail.com', config)).toBe(false);
    expect(isAllowedSender('broken@', config)).toBe(false);
    expect(isAllowedSender('', config)).toBe(false);
  });
});

describe('config', () => {
  it('applies the documented defaults', () => {
    const config = loadConfig({
      GATEWAY_SMTP_USER: 'u',
      GATEWAY_SMTP_PASSWORD: 'p',
      BREVO_API_KEY: 'k',
      ALLOWED_SENDER_DOMAINS: 'sylux.com.br',
    });
    expect(config.smtp.host).toBe('::');
    expect(config.health.host).toBe('::');
    expect(config.smtp.port).toBe(2525);
    expect(config.smtp.maxBytes).toBe(10 * 1024 * 1024);
    expect(config.smtp.starttls).toBe(false);
    expect(config.brevo.apiUrl).toBe('https://api.brevo.com/v3/smtp/email');
    expect(config.health.port).toBe(8080);
  });

  it('requires a sender allowlist so the gateway is not an open relay', () => {
    expect(() =>
      loadConfig({ GATEWAY_SMTP_USER: 'u', GATEWAY_SMTP_PASSWORD: 'p', BREVO_API_KEY: 'k' }),
    ).toThrow(/ALLOWED_SENDER_DOMAINS/);
  });

  it('requires credentials and the Brevo key', () => {
    expect(() => loadConfig({ ALLOWED_SENDER_DOMAINS: 'sylux.com.br' })).toThrow(/GATEWAY_SMTP_USER/);
    expect(() =>
      loadConfig({ ALLOWED_SENDER_DOMAINS: 'sylux.com.br', GATEWAY_SMTP_USER: 'u', GATEWAY_SMTP_PASSWORD: 'p' }),
    ).toThrow(/BREVO_API_KEY/);
  });

  it('requires a key pair when STARTTLS is enabled', () => {
    expect(() => loadConfig({ ...BASE_ENV, SMTP_STARTTLS: 'true' })).toThrow(/SMTP_TLS_KEY/);
    const config = loadConfig({
      ...BASE_ENV,
      SMTP_STARTTLS: 'true',
      SMTP_TLS_KEY: '-----BEGIN PRIVATE KEY-----',
      SMTP_TLS_CERT: '-----BEGIN CERTIFICATE-----',
    });
    expect(config.smtp.starttls).toBe(true);
  });
});

describe('logger', () => {
  it('redacts secrets and sensitive keys', () => {
    const lines: string[] = [];
    const logger = createLogger({
      level: 'debug',
      secrets: ['xkeysib-abcdef'],
      write: (line) => lines.push(line),
    });

    logger.info('event', { apiKey: 'xkeysib-abcdef', detail: 'called with xkeysib-abcdef', nested: { password: 'p' } });

    const entry = JSON.parse(lines[0]!) as Record<string, unknown>;
    expect(entry.apiKey).toBe('[redacted]');
    expect(entry.detail).toBe('called with [redacted]');
    expect((entry.nested as Record<string, unknown>).password).toBe('[redacted]');
  });

  it('respects the configured level', () => {
    const lines: string[] = [];
    const logger = createLogger({ level: 'warn', write: (line) => lines.push(line) });
    logger.debug('skipped');
    logger.info('skipped');
    logger.warn('kept');
    expect(lines).toHaveLength(1);
  });
});

describe('idempotency store', () => {
  it('forgets entries once the window passed', () => {
    let clock = 1000;
    const store = new IdempotencyStore({ ttlMs: 100, maxEntries: 10, now: () => clock });

    store.reserve('a');
    store.commit('a', '<id>');
    expect(store.inspect('a')).toEqual({ state: 'accepted', messageId: '<id>' });

    clock += 101;
    expect(store.inspect('a')).toEqual({ state: 'unknown' });
  });

  it('reports a reserved key as in flight and releases it on failure', () => {
    const store = new IdempotencyStore({ ttlMs: 1000, maxEntries: 10 });
    expect(store.reserve('b')).toBe(true);
    expect(store.inspect('b')).toEqual({ state: 'in-flight' });
    expect(store.reserve('b')).toBe(false);
    store.release('b');
    expect(store.inspect('b')).toEqual({ state: 'unknown' });
  });
});

describe('brevo classifier', () => {
  it('reads messageIds arrays', () => {
    expect(classifyBrevoResponse(201, JSON.stringify({ messageIds: ['<a@brevo>', '<b@brevo>'] }))).toEqual({
      kind: 'accepted',
      messageId: '<a@brevo>',
    });
  });

  it('reads the Retry-After header as an HTTP date', () => {
    const future = new Date(Date.now() + 30000).toUTCString();
    const verdict = classifyBrevoResponse(429, '{}', future);
    expect(verdict.kind).toBe('rejected');
    if (verdict.kind === 'rejected') {
      expect(verdict.smtpCode).toBe(451);
      expect(verdict.retryable).toBe(true);
      expect(verdict.retryAfterSeconds).toBeGreaterThan(0);
    }
  });

  it('marks aborted requests as retryable timeouts', () => {
    const error = new Error('aborted');
    error.name = 'AbortError';
    const verdict = transportFailure(error);
    expect(verdict).toMatchObject({ kind: 'rejected', smtpCode: 451, reason: 'timeout', retryable: true });
  });
});

describe('payload mapping', () => {
  it('falls back to the envelope when the headers carry no recipients', async () => {
    const parsed = await simpleParser(
      ['From: no-reply@sylux.com.br', 'Subject: sem to', 'Content-Type: text/plain', '', 'corpo'].join('\r\n'),
    );
    const payload = buildBrevoPayload(parsed, { mailFrom: 'no-reply@sylux.com.br', rcptTo: ['alvo@example.com'] }, {
      defaultTags: [],
    });
    expect(payload.to).toEqual([{ email: 'alvo@example.com' }]);
    expect(payload.bcc).toBeUndefined();
  });

  it('refuses a message without a body', async () => {
    const parsed = await simpleParser(
      ['From: no-reply@sylux.com.br', 'To: alvo@example.com', 'Subject: vazio', 'Content-Type: text/plain', '', ''].join(
        '\r\n',
      ),
    );
    expect(() =>
      buildBrevoPayload(parsed, { mailFrom: 'no-reply@sylux.com.br', rcptTo: ['alvo@example.com'] }, { defaultTags: [] }),
    ).toThrow(MappingError);
  });

  it('keeps both bodies of an alternative message', async () => {
    const parsed = await simpleParser(
      [
        'From: "Sylux" <no-reply@sylux.com.br>',
        'To: alvo@example.com',
        'Subject: alternativo',
        'MIME-Version: 1.0',
        'Content-Type: multipart/alternative; boundary="ALT"',
        '',
        '--ALT',
        'Content-Type: text/plain; charset=utf-8',
        '',
        'versao texto',
        '--ALT',
        'Content-Type: text/html; charset=utf-8',
        '',
        '<p>versao html</p>',
        '--ALT--',
        '',
      ].join('\r\n'),
    );
    const payload = buildBrevoPayload(parsed, { mailFrom: 'no-reply@sylux.com.br', rcptTo: ['alvo@example.com'] }, {
      defaultTags: [],
    });
    expect(payload.textContent).toContain('versao texto');
    expect(payload.htmlContent).toContain('<p>versao html</p>');
  });

  it('does not duplicate a recipient that appears in To and in the envelope', async () => {
    const parsed = await simpleParser(buildMessage({ to: 'alvo@example.com' }));
    const payload = buildBrevoPayload(parsed, { mailFrom: 'no-reply@sylux.com.br', rcptTo: ['ALVO@example.com'] }, {
      defaultTags: [],
    });
    expect(payload.to).toEqual([{ email: 'alvo@example.com' }]);
    expect(payload.bcc).toBeUndefined();
  });
});
