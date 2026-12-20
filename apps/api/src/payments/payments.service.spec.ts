import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentsService } from './payments.service.js';
import type { GmailClient, MailMessage } from './gmail.client.js';
import type { AppEnv } from '../config/env.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { BillingService } from '../billing/billing.service.js';
import type { PaymentsPulse } from './payments.pulse.js';
import type { Order, Payment } from '../generated/prisma/client.js';

const RECEIVED_AT = new Date('2026-11-28T13:00:00.000Z');

function env(overrides: Partial<AppEnv['payments']> = {}): AppEnv {
  return {
    payments: {
      enabled: true,
      sender: 'todomundo@nubank.com.br',
      pollIntervalSec: 120,
      fastPollMs: 1000,
      fastLookbackMinutes: 10,
      minSweepGapMs: 350,
      lookbackHours: 48,
      matchWindowMinutes: 5,
      gmailUser: 'me',
      oauthClientId: 'client',
      oauthClientSecret: 'secret',
      refreshToken: 'token',
      ...overrides,
    },
  } as AppEnv;
}

function order(overrides: Partial<Order> = {}): Order {
  return {
    id: 'order-1',
    reference: 'LG-ABCDEF',
    userId: 'user-1',
    plan: 'MONTHLY',
    amountCents: 2700,
    payerName: 'Luis Henrique Gomes',
    payerKey: 'luis henrique gomes',
    status: 'AWAITING_PAYMENT',
    expiresAt: new Date(RECEIVED_AT.getTime() + 180_000),
    paidAt: null,
    createdAt: new Date(RECEIVED_AT.getTime() - 120_000),
    updatedAt: RECEIVED_AT,
    ...overrides,
  } as Order;
}

function message(subject: string, body: string): MailMessage {
  return { id: 'msg-1', threadId: 'thread-1', receivedAt: RECEIVED_AT, subject, from: 'Nubank <todomundo@nubank.com.br>', body };
}

const CREDIT = message(
  'Você recebeu uma transferência de R$ 27,00',
  '<p>Pix recebido</p><p>Valor: R$ 27,00</p><p>Quem te enviou: Luis Henrique Gomes</p>',
);

describe('PaymentsService.sync', () => {
  let prisma: {
    payment: { findMany: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
    order: { findMany: ReturnType<typeof vi.fn>; updateMany: ReturnType<typeof vi.fn>; count: ReturnType<typeof vi.fn> };
  };
  let gmail: { listSince: ReturnType<typeof vi.fn>; fetchMessage: ReturnType<typeof vi.fn> };
  let billing: { activate: ReturnType<typeof vi.fn> };

  const build = (appEnv: AppEnv = env()) =>
    new PaymentsService(
      appEnv,
      prisma as unknown as PrismaService,
      gmail as unknown as GmailClient,
      billing as unknown as BillingService,
      { register: () => undefined, ping: async () => undefined } as unknown as PaymentsPulse,
    );

  beforeEach(() => {
    prisma = {
      order: { findMany: vi.fn(async () => []), updateMany: vi.fn(async () => ({ count: 0 })), count: vi.fn(async () => 0) },
      payment: {
        findMany: vi.fn(async () => []),
        create: vi.fn(async ({ data }: { data: Payment }) => ({ ...data, id: 'payment-1' })),
        update: vi.fn(async () => ({})),
      },
    };
    gmail = { listSince: vi.fn(async () => ['msg-1']), fetchMessage: vi.fn(async () => CREDIT) };
    billing = { activate: vi.fn(async () => undefined) };
  });

  it('stores an incoming transfer and activates the matching order', async () => {
    prisma.order.findMany.mockResolvedValue([order()]);

    const report = await build().sync();

    expect(report).toMatchObject({ checked: 1, stored: 1, matched: 1 });
    expect(prisma.payment.create.mock.calls[0][0].data).toMatchObject({
      kind: 'CREDIT',
      amountCents: 2700,
      payerName: 'Luis Henrique Gomes',
      payerKey: 'luis henrique gomes',
    });
    expect(prisma.payment.update).toHaveBeenCalledWith({ where: { id: 'payment-1' }, data: { orderId: 'order-1', matchScore: 0 } });
    expect(billing.activate).toHaveBeenCalledOnce();
  });

  it('only considers orders whose window covers the payment', async () => {
    prisma.order.findMany.mockResolvedValue([order()]);

    await build().sync();

    expect(prisma.order.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'AWAITING_PAYMENT',
          amountCents: 2700,
          expiresAt: { gte: RECEIVED_AT },
        }),
      }),
    );
  });

  it('skips a debit notification', async () => {
    gmail.fetchMessage.mockResolvedValue(message('Transferência enviada', '<p>Você enviou R$ 27,00 para Maria Souza</p>'));
    prisma.order.findMany.mockResolvedValue([order()]);

    const report = await build().sync();

    expect(report.matched).toBe(0);
    expect(prisma.order.findMany).not.toHaveBeenCalled();
    expect(billing.activate).not.toHaveBeenCalled();
  });

  it('releases an order whose declared payer differs from the bank name', async () => {
    prisma.order.findMany.mockResolvedValue([order({ payerName: 'Luis Henrique Pereira', payerKey: 'luis henrique pereira' })]);

    const report = await build().sync();

    expect(report.matched).toBe(1);
    expect(billing.activate).toHaveBeenCalledOnce();
  });

  it('picks the order opened closest to the payment when several fit the window', async () => {
    prisma.order.findMany.mockResolvedValue([
      order({ id: 'order-far', reference: 'LG-FAR111', createdAt: new Date(RECEIVED_AT.getTime() - 240_000) }),
      order({ id: 'order-near', reference: 'LG-NEAR11', createdAt: new Date(RECEIVED_AT.getTime() - 30_000) }),
    ]);

    const report = await build().sync();

    expect(report.matched).toBe(1);
    expect(prisma.payment.update).toHaveBeenCalledWith({ where: { id: 'payment-1' }, data: { orderId: 'order-near', matchScore: 0 } });
  });

  it('matches by timing alone when the payer name is unreadable', async () => {
    gmail.fetchMessage.mockResolvedValue(message('Pix recebido', '<p>Um valor de R$ 27,00 entrou na sua conta</p>'));
    prisma.order.findMany.mockResolvedValue([order()]);

    const report = await build().sync();

    expect(report.matched).toBe(1);
    expect(prisma.payment.update).toHaveBeenCalledWith({ where: { id: 'payment-1' }, data: { orderId: 'order-1', matchScore: 0 } });
  });

  it('ignores a message that was already stored', async () => {
    prisma.payment.findMany.mockResolvedValue([{ messageId: 'msg-1' }]);

    const report = await build().sync();

    expect(report).toMatchObject({ checked: 1, stored: 0, matched: 0 });
    expect(gmail.fetchMessage).not.toHaveBeenCalled();
  });

  it('expires orders whose window has closed and reports it', async () => {
    prisma.order.updateMany.mockResolvedValue({ count: 3 });
    gmail.listSince.mockResolvedValue([]);

    const report = await build().sync();

    expect(report.expired).toBe(3);
  });

  it('reads only the recent window when the sweep runs in fast mode', async () => {
    const before = Date.now();
    await build().sync({ lookbackMs: 10 * 60_000 });

    const since = gmail.listSince.mock.calls[0][1] as Date;
    const window = before - since.getTime();
    expect(window).toBeGreaterThan(10 * 60_000 - 1_000);
    expect(window).toBeLessThan(11 * 60_000);
  });

  it('reuses a sweep that is already running instead of hitting Gmail twice', async () => {
    const service = build();
    const [first, second] = await Promise.all([service.sync(), service.sync()]);

    expect(first).toBe(second);
    expect(gmail.listSince).toHaveBeenCalledOnce();
  });

  it('does nothing but expire orders when Gmail is not configured', async () => {
    const report = await build(env({ enabled: false })).sync();

    expect(gmail.listSince).not.toHaveBeenCalled();
    expect(report.skipped).toContain('Gmail credentials are not configured');
  });
});

describe('PaymentsService watcher', () => {
  let prisma: {
    payment: { findMany: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
    order: { findMany: ReturnType<typeof vi.fn>; updateMany: ReturnType<typeof vi.fn>; count: ReturnType<typeof vi.fn> };
  };
  let gmail: { listSince: ReturnType<typeof vi.fn>; fetchMessage: ReturnType<typeof vi.fn> };

  const build = () =>
    new PaymentsService(
      env(),
      prisma as unknown as PrismaService,
      gmail as unknown as GmailClient,
      { activate: vi.fn(async () => undefined) } as unknown as BillingService,
      { register: () => undefined, ping: async () => undefined } as unknown as PaymentsPulse,
    );

  beforeEach(() => {
    prisma = {
      order: { findMany: vi.fn(async () => []), updateMany: vi.fn(async () => ({ count: 0 })), count: vi.fn(async () => 0) },
      payment: {
        findMany: vi.fn(async () => [{ messageId: 'msg-1' }]),
        create: vi.fn(async () => null),
        update: vi.fn(async () => ({})),
      },
    };
    gmail = { listSince: vi.fn(async () => ['msg-1']), fetchMessage: vi.fn(async () => CREDIT) };
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('sweeps the inbox every second while a charge is open', async () => {
    prisma.order.count.mockResolvedValue(1);
    const service = build();
    service.onModuleInit();

    await vi.advanceTimersByTimeAsync(2_000);
    expect(gmail.listSince).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(5_000);
    expect(gmail.listSince).toHaveBeenCalledTimes(6);

    service.onModuleDestroy();
  });

  it('falls back to the idle interval when no charge is open', async () => {
    const service = build();
    service.onModuleInit();

    await vi.advanceTimersByTimeAsync(2_000);
    expect(gmail.listSince).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(60_000);
    expect(gmail.listSince).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(61_000);
    expect(gmail.listSince).toHaveBeenCalledTimes(2);

    service.onModuleDestroy();
  });

  it('stops scheduling once the module is destroyed', async () => {
    prisma.order.count.mockResolvedValue(1);
    const service = build();
    service.onModuleInit();

    await vi.advanceTimersByTimeAsync(2_000);
    service.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(gmail.listSince).toHaveBeenCalledOnce();
  });
});
