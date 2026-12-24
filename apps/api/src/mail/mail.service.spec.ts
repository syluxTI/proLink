import { beforeEach, describe, expect, it, vi } from 'vitest';

const sendMail = vi.fn();
const createTransport = vi.fn((_options?: unknown) => ({ sendMail }));

vi.mock('nodemailer', () => ({
  createTransport,
  default: { createTransport },
}));

const { MailService, buildSmtpTransportOptions, isInternalSmtpHost } = await import('./mail.service.js');
type AppEnvLike = Parameters<typeof buildSmtpTransportOptions>[0];

function env(overrides: Partial<AppEnvLike> = {}) {
  return {
    mail: {
      driver: 'smtp' as const,
      from: 'Sylux <no-reply@sylux.com.br>',
      replyTo: undefined,
      resendApiKey: undefined,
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

describe('MailService smtp driver', () => {
  beforeEach(() => {
    sendMail.mockReset();
    createTransport.mockClear();
  });

  it('sends through the gateway and reports success', async () => {
    sendMail.mockResolvedValue({ messageId: '<x@sylux.com.br>', response: '250 Ok: queued as <brevo-id>' });
    const service = new MailService(env() as never);

    const sent = await service.send({ to: 'destino@example.com', subject: 'Oi', html: '<p>Oi</p>', text: 'Oi' });

    expect(sent).toBe(true);
    expect(createTransport).toHaveBeenCalledTimes(1);
    expect(createTransport.mock.calls[0]![0]).toMatchObject({ allowInternalNetworkInterfaces: true, port: 2525 });
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'destino@example.com', from: 'Sylux <no-reply@sylux.com.br>' }),
    );
  });

  it('gives up at once on a permanent 550 from the gateway', async () => {
    const error = Object.assign(new Error('550 Error'), {
      responseCode: 550,
      response: '550 Error: sender address is not allowed on this gateway',
    });
    sendMail.mockRejectedValue(error);
    const service = new MailService(env() as never);

    const sent = await service.send({ to: 'destino@example.com', subject: 'Oi', html: '<p>Oi</p>', text: 'Oi' });

    expect(sent).toBe(false);
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it('retries a 451 from the gateway before reporting failure', async () => {
    vi.useFakeTimers();
    try {
      const error = Object.assign(new Error('451 Temporary failure'), {
        responseCode: 451,
        response: '451 Temporary failure: Brevo rate limit reached',
      });
      sendMail.mockRejectedValue(error);
      const service = new MailService(env() as never);

      const pending = service.send({ to: 'destino@example.com', subject: 'Oi', html: '<p>Oi</p>', text: 'Oi' });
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
      const service = new MailService(env() as never);

      const pending = service.send({ to: 'destino@example.com', subject: 'Oi', html: '<p>Oi</p>', text: 'Oi' });
      await vi.advanceTimersByTimeAsync(60000);

      expect(await pending).toBe(true);
      expect(sendMail).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does nothing but warn when SMTP_HOST is missing', async () => {
    const service = new MailService(env({ host: undefined }) as never);

    const sent = await service.send({ to: 'destino@example.com', subject: 'Oi', html: '<p>Oi</p>', text: 'Oi' });

    expect(sent).toBe(false);
    expect(createTransport).not.toHaveBeenCalled();
  });
});
