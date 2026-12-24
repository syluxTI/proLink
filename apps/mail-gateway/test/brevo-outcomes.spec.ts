import { afterEach, describe, expect, it } from 'vitest';
import { jsonResponse, startHarness, type Harness, type Responder } from './helpers/harness.js';
import { runSession } from './helpers/session.js';
import { replyCode } from './helpers/smtp-client.js';

let harness: Harness | null = null;

afterEach(async () => {
  await harness?.stop();
  harness = null;
});

interface OutcomeCase {
  name: string;
  responder: Responder;
  expectedCode: number;
  expectedText?: string;
  expectedLevel: 'info' | 'warn' | 'error';
  expectedEvent: string;
}

const cases: OutcomeCase[] = [
  {
    name: '201 created',
    responder: () => jsonResponse(201, { messageId: '<brevo-201@smtp-relay.mailin.fr>' }),
    expectedCode: 250,
    expectedText: '<brevo-201@smtp-relay.mailin.fr>',
    expectedLevel: 'info',
    expectedEvent: 'mail.accepted',
  },
  {
    name: '400 invalid_parameter',
    responder: () => jsonResponse(400, { code: 'invalid_parameter', message: 'to[0].email is invalid' }),
    expectedCode: 550,
    expectedText: 'to[0].email is invalid',
    expectedLevel: 'warn',
    expectedEvent: 'mail.rejected_permanent',
  },
  {
    name: '401 unauthorized',
    responder: () => jsonResponse(401, { code: 'unauthorized', message: 'Key not found' }),
    expectedCode: 451,
    expectedText: 'BREVO_API_KEY',
    expectedLevel: 'error',
    expectedEvent: 'mail.rejected_temporary',
  },
  {
    name: '402 not_enough_credits',
    responder: () => jsonResponse(402, { code: 'not_enough_credits', message: 'Not enough credits' }),
    expectedCode: 451,
    expectedText: 'Not enough credits',
    expectedLevel: 'error',
    expectedEvent: 'mail.rejected_temporary',
  },
  {
    name: '403 account blocked',
    responder: () => jsonResponse(403, { code: 'account_under_validation', message: 'Account blocked' }),
    expectedCode: 451,
    expectedText: 'Account blocked',
    expectedLevel: 'error',
    expectedEvent: 'mail.rejected_temporary',
  },
  {
    name: '404 not found',
    responder: () => jsonResponse(404, { code: 'document_not_found', message: 'Resource not found' }),
    expectedCode: 451,
    expectedText: 'Resource not found',
    expectedLevel: 'error',
    expectedEvent: 'mail.rejected_temporary',
  },
  {
    name: '429 rate limit',
    responder: () => jsonResponse(429, { code: 'too_many_requests', message: 'Rate limit' }, { 'retry-after': '42' }),
    expectedCode: 451,
    expectedText: 'retry in 42s',
    expectedLevel: 'warn',
    expectedEvent: 'mail.rejected_temporary',
  },
  {
    name: '500 server error',
    responder: () => jsonResponse(500, { message: 'Internal error' }),
    expectedCode: 451,
    expectedText: 'Brevo answered 500',
    expectedLevel: 'warn',
    expectedEvent: 'mail.rejected_temporary',
  },
  {
    name: '503 server error',
    responder: () => jsonResponse(503, 'service unavailable'),
    expectedCode: 451,
    expectedText: 'Brevo answered 503',
    expectedLevel: 'warn',
    expectedEvent: 'mail.rejected_temporary',
  },
  {
    name: 'timeout',
    responder: () => {
      const error = new Error('The operation was aborted due to timeout');
      error.name = 'TimeoutError';
      throw error;
    },
    expectedCode: 451,
    expectedText: 'did not answer in time',
    expectedLevel: 'warn',
    expectedEvent: 'mail.rejected_temporary',
  },
  {
    name: 'network failure',
    responder: () => {
      throw new TypeError('fetch failed');
    },
    expectedCode: 451,
    expectedText: 'Could not reach the Brevo API',
    expectedLevel: 'warn',
    expectedEvent: 'mail.rejected_temporary',
  },
  {
    name: 'non JSON body on success',
    responder: () => new Response('<html>gateway timeout</html>', { status: 201, headers: { 'content-type': 'text/html' } }),
    expectedCode: 451,
    expectedText: 'not JSON',
    expectedLevel: 'error',
    expectedEvent: 'mail.rejected_temporary',
  },
  {
    name: 'success without messageId',
    responder: () => jsonResponse(200, { ok: true }),
    expectedCode: 451,
    expectedText: 'without a messageId',
    expectedLevel: 'error',
    expectedEvent: 'mail.rejected_temporary',
  },
  {
    name: '418 unexpected client error',
    responder: () => jsonResponse(418, { code: 'teapot', message: 'Unexpected' }),
    expectedCode: 451,
    expectedText: 'Unexpected',
    expectedLevel: 'error',
    expectedEvent: 'mail.rejected_temporary',
  },
];

describe('brevo outcome to smtp reply', () => {
  it.each(cases)('answers $name with the mapped reply', async (testCase) => {
    harness = await startHarness({
      env: { BREVO_RETRY_ATTEMPTS: '1' },
      fallback: testCase.responder,
    });

    const result = await runSession(harness.port);

    expect(replyCode(result.data)).toBe(testCase.expectedCode);
    if (testCase.expectedText) expect(result.data).toContain(testCase.expectedText);

    const entry = harness.logs.find((item) => item.msg === testCase.expectedEvent);
    expect(entry).toBeDefined();
    expect(entry?.level).toBe(testCase.expectedLevel);
  });

  it('never answers 250 when Brevo did not confirm the message', async () => {
    harness = await startHarness({
      env: { BREVO_RETRY_ATTEMPTS: '1' },
      fallback: () => jsonResponse(201, { ok: 'created but no id' }),
    });

    const result = await runSession(harness.port);

    expect(replyCode(result.data)).not.toBe(250);
    expect(harness.stats().accepted).toBe(0);
  });
});
