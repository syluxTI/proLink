import { GATEWAY_PASSWORD, GATEWAY_USER, buildMessage } from './harness.js';
import { SmtpTestClient, plainAuthToken, replyCode } from './smtp-client.js';

export interface SessionResult {
  greeting: string;
  ehlo: string;
  auth: string;
  mailFrom: string;
  rcptTo: string[];
  ready: string;
  data: string;
  quit: string;
}

export async function runSession(
  port: number,
  options: {
    user?: string;
    password?: string;
    mailFrom?: string;
    rcptTo?: string[];
    message?: string;
  } = {},
): Promise<SessionResult> {
  const { client, greeting } = await SmtpTestClient.connect(port);
  try {
    if (replyCode(greeting) !== 220) {
      return { greeting, ehlo: '', auth: '', mailFrom: '', rcptTo: [], ready: '', data: '', quit: '' };
    }
    const ehlo = await client.command('EHLO api.railway.internal');
    const auth = await client.command(
      `AUTH PLAIN ${plainAuthToken(options.user ?? GATEWAY_USER, options.password ?? GATEWAY_PASSWORD)}`,
    );
    if (replyCode(auth) !== 235) {
      return {
        greeting,
        ehlo,
        auth,
        mailFrom: '',
        rcptTo: [],
        ready: '',
        data: '',
        quit: await client.quit(),
      };
    }

    const mailFrom = await client.command(`MAIL FROM:<${options.mailFrom ?? 'no-reply@sylux.com.br'}>`);
    if (replyCode(mailFrom) !== 250) {
      return { greeting, ehlo, auth, mailFrom, rcptTo: [], ready: '', data: '', quit: await client.quit() };
    }

    const rcptTo: string[] = [];
    for (const recipient of options.rcptTo ?? ['destino@example.com']) {
      rcptTo.push(await client.command(`RCPT TO:<${recipient}>`));
    }
    if (rcptTo.some((reply) => replyCode(reply) !== 250)) {
      return { greeting, ehlo, auth, mailFrom, rcptTo, ready: '', data: '', quit: await client.quit() };
    }

    const { ready, result } = await client.sendData(options.message ?? buildMessage());
    const quit = await client.quit();
    return { greeting, ehlo, auth, mailFrom, rcptTo, ready, data: result, quit };
  } finally {
    client.destroy();
  }
}
