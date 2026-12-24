import { afterEach, describe, expect, it } from 'vitest';
import { buildMessage, jsonResponse, startHarness, type Harness } from './helpers/harness.js';
import { runSession } from './helpers/session.js';
import { replyCode } from './helpers/smtp-client.js';

let harness: Harness | null = null;

afterEach(async () => {
  await harness?.stop();
  harness = null;
});

describe('reliability', () => {
  it('retries transient failures with exponential backoff and jitter', async () => {
    harness = await startHarness({
      responders: [
        () => jsonResponse(500, { message: 'boom' }),
        () => jsonResponse(502, { message: 'boom' }),
        () => jsonResponse(201, { messageId: '<after-retry@brevo>' }),
      ],
    });

    const result = await runSession(harness.port);

    expect(replyCode(result.data)).toBe(250);
    expect(harness.calls).toHaveLength(3);
    expect(harness.sleeps).toEqual([375, 750]);
  });

  it('honours the Retry-After header of a 429', async () => {
    harness = await startHarness({
      responders: [
        () => jsonResponse(429, { message: 'slow down' }, { 'retry-after': '2' }),
        () => jsonResponse(201, { messageId: '<after-429@brevo>' }),
      ],
    });

    const result = await runSession(harness.port);

    expect(replyCode(result.data)).toBe(250);
    expect(harness.sleeps).toEqual([2000]);
  });

  it('does not retry a permanent rejection', async () => {
    harness = await startHarness({
      fallback: () => jsonResponse(400, { code: 'invalid_parameter', message: 'bad sender' }),
    });

    const result = await runSession(harness.port);

    expect(replyCode(result.data)).toBe(550);
    expect(harness.calls).toHaveLength(1);
    expect(harness.sleeps).toEqual([]);
  });

  it('does not retry an unauthorized key, it is a configuration failure', async () => {
    harness = await startHarness({
      fallback: () => jsonResponse(401, { code: 'unauthorized', message: 'Key not found' }),
    });

    const result = await runSession(harness.port);

    expect(replyCode(result.data)).toBe(451);
    expect(harness.calls).toHaveLength(1);
  });

  it('suppresses a resend of the same Message-ID inside the idempotency window', async () => {
    harness = await startHarness({ fallback: () => jsonResponse(201, { messageId: '<once@brevo>' }) });

    const first = await runSession(harness.port, { message: buildMessage({ messageId: '<same@sylux.com.br>' }) });
    const second = await runSession(harness.port, { message: buildMessage({ messageId: '<same@sylux.com.br>' }) });

    expect(replyCode(first.data)).toBe(250);
    expect(replyCode(second.data)).toBe(250);
    expect(second.data).toContain('duplicate suppressed');
    expect(harness.calls).toHaveLength(1);
    expect(harness.stats().deduplicated).toBe(1);
  });

  it('delivers two messages with different Message-IDs', async () => {
    harness = await startHarness({ fallback: () => jsonResponse(201, { messageId: '<ok@brevo>' }) });

    await runSession(harness.port, { message: buildMessage({ messageId: '<one@sylux.com.br>' }) });
    await runSession(harness.port, { message: buildMessage({ messageId: '<two@sylux.com.br>' }) });

    expect(harness.calls).toHaveLength(2);
    expect(harness.stats().deduplicated).toBe(0);
  });

  it('lets the sender resend a message that failed, the key is only kept on success', async () => {
    harness = await startHarness({
      env: { BREVO_RETRY_ATTEMPTS: '1' },
      responders: [() => jsonResponse(503, { message: 'down' }), () => jsonResponse(201, { messageId: '<second-try@brevo>' })],
    });

    const first = await runSession(harness.port, { message: buildMessage({ messageId: '<requeued@sylux.com.br>' }) });
    const second = await runSession(harness.port, { message: buildMessage({ messageId: '<requeued@sylux.com.br>' }) });

    expect(replyCode(first.data)).toBe(451);
    expect(replyCode(second.data)).toBe(250);
    expect(harness.calls).toHaveLength(2);
  });

  it('rate limits messages per remote address', async () => {
    harness = await startHarness({ env: { RATE_LIMIT_MAX_MESSAGES: '1' } });

    const first = await runSession(harness.port);
    const second = await runSession(harness.port, { message: buildMessage({ messageId: '<rl-2@sylux.com.br>' }) });

    expect(replyCode(first.data)).toBe(250);
    expect(replyCode(second.mailFrom)).toBe(451);
    expect(harness.calls).toHaveLength(1);
  });

  it('rate limits connections per remote address', async () => {
    harness = await startHarness({ env: { RATE_LIMIT_MAX_CONNECTIONS: '1' } });

    await runSession(harness.port);
    const second = await runSession(harness.port, { message: buildMessage({ messageId: '<rl-3@sylux.com.br>' }) });

    expect(replyCode(second.greeting)).toBe(421);
  });
});
