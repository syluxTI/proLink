import { createConnection, type Socket } from 'node:net';

const REPLY = /^(?:\d{3}-[^\r\n]*\r\n)*\d{3} [^\r\n]*\r\n/;

export class SmtpTestClient {
  private buffer = '';
  private readonly waiters: Array<(reply: string) => void> = [];
  private failure: Error | null = null;

  private constructor(private readonly socket: Socket) {
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      this.buffer += chunk;
      this.drain();
    });
    socket.on('error', (error: Error) => {
      this.failure = error;
    });
  }

  private drain(): void {
    while (this.waiters.length > 0) {
      const match = REPLY.exec(this.buffer);
      if (!match) return;
      this.buffer = this.buffer.slice(match[0].length);
      const waiter = this.waiters.shift();
      waiter?.(match[0]);
    }
  }

  private read(): Promise<string> {
    if (this.failure) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timed out waiting for an SMTP reply')), 10000);
      this.waiters.push((reply) => {
        clearTimeout(timer);
        resolve(reply);
      });
      this.drain();
    });
  }

  static async connect(port: number, host = '127.0.0.1'): Promise<{ client: SmtpTestClient; greeting: string }> {
    const socket = createConnection({ port, host });
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('error', reject);
    });
    const client = new SmtpTestClient(socket);
    const greeting = await client.read();
    return { client, greeting };
  }

  async command(line: string): Promise<string> {
    this.socket.write(`${line}\r\n`);
    return this.read();
  }

  async sendData(message: string): Promise<{ ready: string; result: string }> {
    const ready = await this.command('DATA');
    const stuffed = message.replace(/\r?\n/g, '\r\n').replace(/\r\n\./g, '\r\n..');
    this.socket.write(`${stuffed}\r\n.\r\n`);
    const result = await this.read();
    return { ready, result };
  }

  async quit(): Promise<string> {
    const reply = await this.command('QUIT');
    this.socket.end();
    return reply;
  }

  destroy(): void {
    this.socket.destroy();
  }
}

export function replyCode(reply: string): number {
  const lines = reply.trim().split(/\r?\n/);
  const last = lines[lines.length - 1] ?? '';
  return Number.parseInt(last.slice(0, 3), 10);
}

export function plainAuthToken(user: string, password: string): string {
  const nul = String.fromCharCode(0);
  return Buffer.from(`${nul}${user}${nul}${password}`, 'utf8').toString('base64');
}
