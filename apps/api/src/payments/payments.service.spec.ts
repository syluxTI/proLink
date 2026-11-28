import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentsService } from './payments.service.js';
import type { GmailClient, MailMessage } from './gmail.client.js';
import type { AppEnv } from '../config/env.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { BillingService } from '../billing/billing.service.js';
import type { Order, Payment } from '../generated/prisma/client.js';

const RECEIVED_AT = new Date('2026-11-28T13:00:00.000Z');

function env(overrides: Partial<AppEnv['payments']> = {}): AppEnv {
  return {
    payments: {
      enabled: true,
      sender: 'todomundo@nubank.com.br',
      pollIntervalSec: 120,
      lookbackHours: 48,
      matchWindowMinutes: 120,
      minNameScore: 0.72,
      requireName: false,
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
    expiresAt: new Date(RECEIVED_AT.getTime() + 3600_000),
    paidAt: null,
    createdAt: new Date(RECEIVED_AT.getTime() - 600_000),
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
    order: { findMany: ReturnType<typeof vi.fn>; updateMany: ReturnType<typeof vi.fn> };
  };
  let gmail: { listSince: ReturnType<typeof vi.fn>; fetchMessage: ReturnType<typeof vi.fn> };
  let billing: { activate: ReturnType<typeof vi.fn> };

  const build = (appEnv: AppEnv = env()) =>
    new PaymentsService(
      appEnv,
      prisma as unknown as PrismaService,
      gmail as unknown as GmailClient,
      billing as unknown as BillingService,
    );

  beforeEach(() => {
    prisma = {
      payment: {
        findMany: vi.fn(async () => []),
        create: vi.fn(async ({ data }: { data: Payment }) => ({ ...data, id: 'payment-1' })),
        update: vi.fn(async () => ({})),
      },
      order: { findMany: vi.fn(async () => []), updateMany: vi.fn(async () => ({ count: 0 })) },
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
    expect(prisma.payment.update).toHaveBeenCalledWith({ where: { id: 'payment-1' }, data: { orderId: 'order-1', matchScore: 1 } });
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

  it('refuses a payer whose surname does not match', async () => {
    prisma.order.findMany.mockResolvedValue([order({ payerName: 'Luis Henrique Pereira', payerKey: 'luis henrique pereira' })]);

    const report = await build().sync();

    expect(report.matched).toBe(0);
    expect(billing.activate).not.toHaveBeenCalled();
  });

  it('refuses to guess when two open orders share the payer and amount', async () => {
    prisma.order.findMany.mockResolvedValue([order(), order({ id: 'order-2', reference: 'LG-222222' })]);

    const report = await build().sync();

    expect(report.matched).toBe(0);
    expect(billing.activate).not.toHaveBeenCalled();
  });

  it('falls back to the single open order when the payer name is unreadable', async () => {
    gmail.fetchMessage.mockResolvedValue(message('Pix recebido', '<p>Um valor de R$ 27,00 entrou na sua conta</p>'));
    prisma.order.findMany.mockResolvedValue([order()]);

    const report = await build().sync();

    expect(report.matched).toBe(1);
    expect(prisma.payment.update).toHaveBeenCalledWith({ where: { id: 'payment-1' }, data: { orderId: 'order-1', matchScore: 0 } });
  });

  it('does not fall back when PAYMENTS_REQUIRE_NAME is on', async () => {
    gmail.fetchMessage.mockResolvedValue(message('Pix recebido', '<p>Um valor de R$ 27,00 entrou na sua conta</p>'));
    prisma.order.findMany.mockResolvedValue([order()]);

    const report = await build(env({ requireName: true })).sync();

    expect(report.matched).toBe(0);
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

  it('does nothing but expire orders when Gmail is not configured', async () => {
    const report = await build(env({ enabled: false })).sync();

    expect(gmail.listSince).not.toHaveBeenCalled();
    expect(report.skipped).toContain('Gmail credentials are not configured');
  });
});
