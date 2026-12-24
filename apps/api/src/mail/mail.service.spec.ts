import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sendMail = vi.fn();
const createTransport = vi.fn((_options?: unknown) => ({ sendMail }));

vi.mock('nodemailer', () => ({
  createTransport,
  default: { createTransport },
}));

const { MailService, buildMailEnvelope, buildResendPayload, buildSmtpTransportOptions, isInternalSmtpHost, isRetryableHttpStatus } =
  await import('./mail.service.js');
type AppEnvLike = Parameters<typeof buildSmtpTransportOptions>[0];

const FROM = 'LoopGate <no-reply@sylux.com.br>';
const REPLY_TO = 'contato@sylux.com.br';

function env(overrides: Partial<AppEnvLike> = {}, mail: Record<string, unknown> = {}) {
  return {
    mail: {
      driver: 'smtp' as const,
      from: FROM,
      replyTo: REPLY_TO,
      resendApiKey: undefined,
      ...mail,
      smtp: {
        host: 'mail-gateway.railway.internal',
        port: 2525,
        secure: false,
        user: 'loopgate',
        pass: 'gateway-password',
        ...overrides,
      },
    },
  };
}

function resendEnv(mail: Record<string, unknown> = {}) {
  return env({}, { driver: 'resend', resendApiKey: 're_test_key', ...mail });
}

const MAIL = {
  to: 'destino@example.com',
  subject: 'Assinatura confirmada — plano Anual',
  html: '<p>Oi</p>',
  text: 'Oi',
  reference: 'LG-ABCDEF',
};

function service(configured: ReturnType<typeof env>) {
  return new MailService(configured as never);
}

function ok(status = 200, body = '{"id":"resend-id"}') {
  return new Response(body, { status, headers: { 'content-type': 'application/json' } });
}

function fetchMock() {
  const mock = vi.fn();
  vi.stubGlobal('fetch', mock);
  return mock;
}

describe('buildSmtpTransportOptions', () => {
  it('lets nodemailer resolve and connect over IPv6 on the Railway private network', () => {
    const options = buildSmtpTransportOptions(env().mail.smtp);

    expect(options.host).toBe('mail-gateway.railway.internal');
    expect(options.port).toBe(2525);
    expect(options.secure).toBe(false);
    expect(options.allowInternalNetworkInterfaces).toBe(true);
    expect(options.auth).toEqual({ user: 'loopgate', pass: 'gateway-password' });
    expect(options.connectionTimeout).toBeGreaterThan(0);
    expect(options).not.toHaveProperty('family');
  });

  it('keeps TLS verification for public relays and relaxes it for internal hosts', () => {
    expect(buildSmtpTransportOptions(env().mail.smtp).tls).toEqual({ rejectUnauthorized: false });
    expect(buildSmtpTransportOptions(env({ host: 'smtp-relay.brevo.com', port: 587 }).mail.smtp).tls).toBeUndefined();
  });

  it('recognises internal hosts', () => {
    expect(isInternalSmtpHost('mail-gateway.railway.internal')).toBe(true);
    expect(isInternalSmtpHost('mail-gateway')).toBe(true);
    expect(isInternalSmtpHost('localhost')).toBe(true);
    expect(isInternalSmtpHost('smtp.gmail.com')).toBe(false);
  });
});

describe('buildMailEnvelope', () => {
  it('stamps the configured sender, reply-to and the charge reference header', () => {
    const envelope = buildMailEnvelope(MAIL, env().mail as never);

    expect(envelope).toEqual({
      from: FROM,
      to: 'destino@example.com',
      subject: MAIL.subject,
      html: '<p>Oi</p>',
      text: 'Oi',
      replyTo: REPLY_TO,
      headers: { 'X-Entity-Ref-ID': 'LG-ABCDEF' },
    });
  });

  it('omits reply-to and the reference header when they are not configured', () => {
    const envelope = buildMailEnvelope(
      { to: 'a@b.com', subject: 's', html: 'h', text: 't' },
      env({}, { replyTo: undefined }).mail as never,
    );

    expect(envelope).not.toHaveProperty('replyTo');
    expect(envelope).not.toHaveProperty('headers');
  });

  it('maps the same envelope onto the Resend payload shape', () => {
    const envelope = buildMailEnvelope(MAIL, env().mail as never);

    expect(buildResendPayload(envelope)).toEqual({
      from: FROM,
      to: ['destino@example.com'],
      subject: MAIL.subject,
      html: '<p>Oi</p>',
      text: 'Oi',
      reply_to: REPLY_TO,
      headers: { 'X-Entity-Ref-ID': 'LG-ABCDEF' },
    });
  });
});

describe('isRetryableHttpStatus', () => {
  it('retries throttling, request timeouts and server faults only', () => {
    expect([408, 429, 500, 502, 503].map(isRetryableHttpStatus)).toEqual([true, true, true, true, true]);
    expect([400, 401, 403, 404, 422].map(isRetryableHttpStatus)).toEqual([false, false, false, false, false]);
  });
});

describe('MailService driver parity', () => {
  beforeEach(() => {
    sendMail.mockReset();
    createTransport.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('produces the same From, Reply-To and headers on smtp and on resend', async () => {
    sendMail.mockResolvedValue({ messageId: '<x@sylux.com.br>', response: '250 Ok' });
    await service(env()).send(MAIL);

    const fetched = fetchMock();
    fetched.mockResolvedValue(ok());
    await service(resendEnv()).send(MAIL);

    const viaSmtp = sendMail.mock.calls[0]![0] as Record<string, unknown>;
    const viaResend = JSON.parse((fetched.mock.calls[0]![1] as { body: string }).body) as Record<string, unknown>;

    expect(viaSmtp.from).toBe(FROM);
    expect(viaResend.from).toBe(FROM);
    expect(viaSmtp.replyTo).toBe(REPLY_TO);
    expect(viaResend.reply_to).toBe(REPLY_TO);
    expect(viaSmtp.headers).toEqual({ 'X-Entity-Ref-ID': 'LG-ABCDEF' });
    expect(viaResend.headers).toEqual({ 'X-Entity-Ref-ID': 'LG-ABCDEF' });
    expect(viaSmtp.subject).toBe(viaResend.subject);
    expect(viaSmtp.html).toBe(viaResend.html);
    expect(viaSmtp.text).toBe(viaResend.text);
    expect(viaSmtp.to).toBe('destino@example.com');
    expect(viaResend.to).toEqual(['destino@example.com']);
  });

  it('logs the message instead of sending it when the driver is log', async () => {
    const fetched = fetchMock();

    const sent = await service(env({}, { driver: 'log' })).send(MAIL);

    expect(sent).toBe(true);
    expect(fetched).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });
});

describe('MailService smtp driver', () => {
  beforeEach(() => {
    sendMail.mockReset();
    createTransport.mockClear();
  });

  it('sends through the gateway and reports success', async () => {
    sendMail.mockResolvedValue({ messageId: '<x@sylux.com.br>', response: '250 Ok: queued as <brevo-id>' });

    const sent = await service(env()).send(MAIL);

    expect(sent).toBe(true);
    expect(createTransport).toHaveBeenCalledTimes(1);
    expect(createTransport.mock.calls[0]![0]).toMatchObject({ allowInternalNetworkInterfaces: true, port: 2525 });
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: 'destino@example.com', from: FROM }));
  });

  it('gives up at once on a permanent 550 from the gateway', async () => {
    sendMail.mockRejectedValue(
      Object.assign(new Error('550 Error'), {
        responseCode: 550,
        response: '550 Error: sender address is not allowed on this gateway',
      }),
    );

    const sent = await service(env()).send(MAIL);

    expect(sent).toBe(false);
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it('retries a 451 from the gateway before reporting failure', async () => {
    vi.useFakeTimers();
    try {
      sendMail.mockRejectedValue(
        Object.assign(new Error('451 Temporary failure'), {
          responseCode: 451,
          response: '451 Temporary failure: Brevo rate limit reached',
        }),
      );

      const pending = service(env()).send(MAIL);
      await vi.advanceTimersByTimeAsync(60000);

      expect(await pending).toBe(false);
      expect(sendMail).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('retries a 451 and succeeds on the second attempt', async () => {
    vi.useFakeTimers();
    try {
      sendMail
        .mockRejectedValueOnce(Object.assign(new Error('451'), { responseCode: 451, response: '451 Temporary failure' }))
        .mockResolvedValueOnce({ messageId: '<x@sylux.com.br>', response: '250 Ok: queued as <brevo-id>' });

      const pending = service(env()).send(MAIL);
      await vi.advanceTimersByTimeAsync(60000);

      expect(await pending).toBe(true);
      expect(sendMail).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('retries a socket timeout reported without a response code', async () => {
    vi.useFakeTimers();
    try {
      sendMail
        .mockRejectedValueOnce(Object.assign(new Error('Connection timeout'), { code: 'ETIMEDOUT' }))
        .mockResolvedValueOnce({ messageId: '<x@sylux.com.br>', response: '250 Ok' });

      const pending = service(env()).send(MAIL);
      await vi.advanceTimersByTimeAsync(60000);

      expect(await pending).toBe(true);
      expect(sendMail).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does nothing but warn when SMTP_HOST is missing', async () => {
    const sent = await service(env({ host: undefined })).send(MAIL);

    expect(sent).toBe(false);
    expect(createTransport).not.toHaveBeenCalled();
  });
});

describe('MailService resend driver', () => {
  let fetched: ReturnType<typeof fetchMock>;

  beforeEach(() => {
    sendMail.mockReset();
    fetched = fetchMock();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('posts the message to the Resend API and reports success', async () => {
    fetched.mockResolvedValue(ok(200));

    const sent = await service(resendEnv()).send(MAIL);

    expect(sent).toBe(true);
    expect(fetched).toHaveBeenCalledTimes(1);
    const [url, init] = fetched.mock.calls[0]! as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer re_test_key');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('does not call the API when RESEND_API_KEY is missing', async () => {
    const sent = await service(resendEnv({ resendApiKey: undefined })).send(MAIL);

    expect(sent).toBe(false);
    expect(fetched).not.toHaveBeenCalled();
  });

  it.each([
    [401, 'invalid API key'],
    [403, 'domain not verified'],
    [422, 'from address is not allowed'],
  ])('gives up at once on HTTP %i', async (status, body) => {
    fetched.mockResolvedValue(ok(status, body));

    const sent = await service(resendEnv()).send(MAIL);

    expect(sent).toBe(false);
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it('retries HTTP 429 and succeeds on the second attempt', async () => {
    vi.useFakeTimers();
    try {
      fetched.mockResolvedValueOnce(ok(429, 'Too many requests')).mockResolvedValueOnce(ok(200));

      const pending = service(resendEnv()).send(MAIL);
      await vi.advanceTimersByTimeAsync(60000);

      expect(await pending).toBe(true);
      expect(fetched).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('retries HTTP 500 three times and then reports failure', async () => {
    vi.useFakeTimers();
    try {
      fetched.mockResolvedValue(ok(503, 'service unavailable'));

      const pending = service(resendEnv()).send(MAIL);
      await vi.advanceTimersByTimeAsync(60000);

      expect(await pending).toBe(false);
      expect(fetched).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('aborts a hanging request, retries it and never rejects', async () => {
    vi.useFakeTimers();
    try {
      fetched.mockImplementation(
        (_url: string, init: { signal: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener('abort', () => {
              reject(init.signal.reason ?? new Error('aborted'));
            });
          }),
      );

      const pending = service(resendEnv()).send(MAIL);
      await vi.advanceTimersByTimeAsync(180000);

      expect(await pending).toBe(false);
      expect(fetched).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('retries a network error and resolves false instead of throwing', async () => {
    vi.useFakeTimers();
    try {
      fetched.mockRejectedValue(new TypeError('fetch failed'));

      const pending = service(resendEnv()).send(MAIL);
      await vi.advanceTimersByTimeAsync(60000);

      await expect(pending).resolves.toBe(false);
      expect(fetched).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('survives an unreadable error body', async () => {
    fetched.mockResolvedValue({
      ok: false,
      status: 400,
      text: () => Promise.reject(new Error('stream already consumed')),
    });

    await expect(service(resendEnv()).send(MAIL)).resolves.toBe(false);
  });
});
