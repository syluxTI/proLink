import { afterEach, describe, expect, it } from 'vitest';
import {
  GATEWAY_PASSWORD,
  GATEWAY_USER,
  buildMessage,
  jsonResponse,
  startHarness,
  type Harness,
} from './helpers/harness.js';
import { runSession } from './helpers/session.js';
import { SmtpTestClient, plainAuthToken, replyCode } from './helpers/smtp-client.js';

let harness: Harness | null = null;

afterEach(async () => {
  await harness?.stop();
  harness = null;
});

describe('smtp conversation', () => {
  it('walks EHLO, AUTH, MAIL FROM, RCPT TO, DATA and QUIT and answers 250 with the Brevo messageId', async () => {
    harness = await startHarness({
      responders: [() => jsonResponse(201, { messageId: '<202612231200.9876543210@smtp-relay.mailin.fr>' })],
    });

    const result = await runSession(harness.port);

    expect(replyCode(result.greeting)).toBe(220);
    expect(replyCode(result.ehlo)).toBe(250);
    expect(result.ehlo).toContain('AUTH');
    expect(result.ehlo).toContain('SIZE 10485760');
    expect(result.ehlo).not.toContain('STARTTLS');
    expect(replyCode(result.auth)).toBe(235);
    expect(replyCode(result.mailFrom)).toBe(250);
    expect(result.rcptTo.map(replyCode)).toEqual([250]);
    expect(replyCode(result.ready)).toBe(354);
    expect(replyCode(result.data)).toBe(250);
    expect(result.data).toContain('<202612231200.9876543210@smtp-relay.mailin.fr>');
    expect(replyCode(result.quit)).toBe(221);

    expect(harness.calls).toHaveLength(1);
    const call = harness.calls[0]!;
    expect(call.url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(call.headers['api-key']).toBe('xkeysib-placeholder-key-for-tests');
    expect(call.headers.accept).toBe('application/json');
    expect(call.headers['content-type']).toBe('application/json');
    expect(call.headers.authorization).toBeUndefined();
    expect(call.body.sender).toEqual({ email: 'no-reply@sylux.com.br', name: 'Sylux' });
    expect(call.body.subject).toBe('Bem-vindo');
    expect(harness.stats().accepted).toBe(1);
  });

  it('refuses invalid credentials with 535 and never calls Brevo', async () => {
    harness = await startHarness();

    const result = await runSession(harness.port, { password: 'wrong-password-entirely' });

    expect(replyCode(result.auth)).toBe(535);
    expect(harness.calls).toHaveLength(0);
    expect(harness.logs.some((entry) => entry.msg === 'smtp.auth_failed')).toBe(true);
  });

  it('refuses an unknown user with 535', async () => {
    harness = await startHarness();

    const result = await runSession(harness.port, { user: 'intruder' });

    expect(replyCode(result.auth)).toBe(535);
    expect(harness.calls).toHaveLength(0);
  });

  it('requires authentication before MAIL FROM', async () => {
    harness = await startHarness();
    const { client } = await SmtpTestClient.connect(harness.port);

    await client.command('EHLO api.railway.internal');
    const mailFrom = await client.command('MAIL FROM:<no-reply@sylux.com.br>');
    await client.quit();
    client.destroy();

    expect(replyCode(mailFrom)).toBe(530);
    expect(harness.calls).toHaveLength(0);
  });

  it('refuses to relay for a sender outside the allowed domains', async () => {
    harness = await startHarness();

    const result = await runSession(harness.port, { mailFrom: 'spammer@gmail.com' });

    expect(replyCode(result.auth)).toBe(235);
    expect(replyCode(result.mailFrom)).toBe(550);
    expect(harness.calls).toHaveLength(0);
    expect(harness.logs.some((entry) => entry.msg === 'smtp.sender_rejected')).toBe(true);
  });

  it('accepts a sender listed in ALLOWED_SENDERS even outside the allowed domains', async () => {
    harness = await startHarness({ env: { ALLOWED_SENDERS: 'relay@partner.example' } });

    const result = await runSession(harness.port, {
      mailFrom: 'relay@partner.example',
      message: buildMessage({ from: 'Relay <relay@partner.example>' }),
    });

    expect(replyCode(result.mailFrom)).toBe(250);
    expect(replyCode(result.data)).toBe(250);
  });

  it('rejects a message larger than MAIL_MAX_BYTES with 552', async () => {
    harness = await startHarness({ env: { MAIL_MAX_BYTES: '1024' } });

    const result = await runSession(harness.port, {
      message: buildMessage({ body: 'x'.repeat(4096) }),
    });

    expect(replyCode(result.data)).toBe(552);
    expect(harness.calls).toHaveLength(0);
  });

  it('rejects a recipient that is not a valid mailbox', async () => {
    harness = await startHarness();

    const result = await runSession(harness.port, { rcptTo: ['destino@localhost'] });

    expect(result.rcptTo.map(replyCode)).toEqual([550]);
    expect(harness.calls).toHaveLength(0);
    expect(harness.logs.some((entry) => entry.msg === 'smtp.recipient_rejected')).toBe(true);
  });

  it('maps named addresses, several recipients, cc and envelope-only bcc', async () => {
    harness = await startHarness();

    const message = buildMessage({
      from: '"Sylux Suporte" <no-reply@sylux.com.br>',
      to: '"Ana Paula" <ana@example.com>, bruno@example.com',
      cc: '"Carlos" <carlos@example.com>',
      body: 'Conteudo simples',
    });

    const result = await runSession(harness.port, {
      rcptTo: ['ana@example.com', 'bruno@example.com', 'carlos@example.com', 'auditoria@sylux.com.br'],
      message,
    });

    expect(replyCode(result.data)).toBe(250);
    const body = harness.calls[0]!.body;
    expect(body.sender).toEqual({ email: 'no-reply@sylux.com.br', name: 'Sylux Suporte' });
    expect(body.to).toEqual([
      { email: 'ana@example.com', name: 'Ana Paula' },
      { email: 'bruno@example.com' },
    ]);
    expect(body.cc).toEqual([{ email: 'carlos@example.com', name: 'Carlos' }]);
    expect(body.bcc).toEqual([{ email: 'auditoria@sylux.com.br' }]);
  });

  it('forwards Reply-To and custom headers and tags', async () => {
    harness = await startHarness({ env: { BREVO_TAGS: 'transactional' } });

    const message = buildMessage({
      extraHeaders: ['Reply-To: "Suporte" <suporte@sylux.com.br>', 'X-Loopgate-Kind: welcome', 'X-Brevo-Tags: welcome,signup'],
    });

    const result = await runSession(harness.port, { message });

    expect(replyCode(result.data)).toBe(250);
    const body = harness.calls[0]!.body;
    expect(body.replyTo).toEqual({ email: 'suporte@sylux.com.br', name: 'Suporte' });
    expect(body.headers).toEqual({ 'X-Loopgate-Kind': 'welcome' });
    expect(body.tags).toEqual(['transactional', 'welcome', 'signup']);
  });

  it('turns a multipart message with an attachment into base64 content', async () => {
    harness = await startHarness();

    const attachmentText = 'relatorio de dezembro';
    const encoded = Buffer.from(attachmentText, 'utf8').toString('base64');
    const message = [
      'From: "Sylux" <no-reply@sylux.com.br>',
      'To: Destino <destino@example.com>',
      'Subject: Relatorio',
      'Message-ID: <multipart-1@sylux.com.br>',
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="LOOPGATE"',
      '',
      '--LOOPGATE',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<p>Segue o relatorio</p>',
      '--LOOPGATE',
      'Content-Type: text/plain; charset=utf-8; name="relatorio.txt"',
      'Content-Disposition: attachment; filename="relatorio.txt"',
      'Content-Transfer-Encoding: base64',
      '',
      encoded,
      '--LOOPGATE--',
      '',
    ].join('\r\n');

    const result = await runSession(harness.port, { message });

    expect(replyCode(result.data)).toBe(250);
    const body = harness.calls[0]!.body as { attachment?: Array<{ name: string; content: string }>; htmlContent?: string };
    expect(body.htmlContent).toContain('<p>Segue o relatorio</p>');
    expect(body.attachment).toHaveLength(1);
    expect(body.attachment![0]!.name).toBe('relatorio.txt');
    expect(Buffer.from(body.attachment![0]!.content, 'base64').toString('utf8')).toBe(attachmentText);
  });

  it('never prints the Brevo key or the gateway password in the logs', async () => {
    harness = await startHarness();

    await runSession(harness.port);
    const serialized = JSON.stringify(harness.logs);

    expect(serialized).not.toContain('xkeysib-placeholder-key-for-tests');
    expect(serialized).not.toContain('a-very-long-gateway-password');
    expect(serialized).not.toContain('Bem-vindo');
  });

  it('answers the health endpoint with the delivery counters', async () => {
    harness = await startHarness();
    await runSession(harness.port);

    const response = await fetch(`http://127.0.0.1:${harness.healthPort}/health`);
    const body = (await response.json()) as { status: string; delivery: { accepted: number } };

    expect(response.status).toBe(200);
    expect(body.status).toBe('ok');
    expect(body.delivery.accepted).toBe(1);
  });

  it('accepts plain AUTH on the private network without TLS', async () => {
    harness = await startHarness();
    const { client } = await SmtpTestClient.connect(harness.port);

    const ehlo = await client.command('EHLO api.railway.internal');
    const auth = await client.command(`AUTH PLAIN ${plainAuthToken(GATEWAY_USER, GATEWAY_PASSWORD)}`);
    await client.quit();
    client.destroy();

    expect(ehlo).not.toContain('STARTTLS');
    expect(replyCode(auth)).toBe(235);
  });
});
