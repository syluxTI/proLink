import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BillingService } from './billing.service.js';
import type { AppEnv } from '../config/env.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { MailService } from '../mail/mail.service.js';
import type { PaymentsPulse } from '../payments/payments.pulse.js';
import type { Order, Payment, Subscription } from '../generated/prisma/client.js';

const DAY_MS = 86_400_000;

function env(): AppEnv {
  return {
    nodeEnv: 'test',
    port: 3000,
    apiPrefix: 'api',
    webOrigins: ['http://localhost:4200'],
    trustProxy: false,
    databaseUrl: 'postgresql://x',
    jwtAccessSecret: 'x'.repeat(32),
    jwtAccessTtl: 900,
    refreshTokenTtlDays: 30,
    cookieSecure: false,
    throttleTtl: 60,
    throttleLimit: 120,
    devAuthEnabled: false,
    claudeModel: 'claude-opus-5',
    uploadsDir: './uploads',
    publicUrl: 'https://loopgate.sylux.com.br',
    pix: {
      key: 'b744f807-8a14-415b-a534-d8cd3d3b3975',
      receiver: '68.946.553 LUIS HENRIQUE DA SILVA GOMES',
      bank: 'Nubank',
      city: 'SAO PAULO',
      postalCode: '05409000',
    },
    annualTrafficBudgetCents: 30000,
    trialDays: 30,
    payments: {
      enabled: false,
      sender: 'todomundo@nubank.com.br',
      pollIntervalSec: 120,
      lookbackHours: 48,
      matchWindowMinutes: 5,
      gmailUser: 'me',
    },
    mail: {
      driver: 'log',
      from: 'Sylux <nao-responda@sylux.com.br>',
      smtp: { port: 465, secure: true },
    },
  } as AppEnv;
}

function subscription(overrides: Partial<Subscription> = {}): Subscription {
  const now = new Date();
  return {
    id: 'sub-1',
    userId: 'user-1',
    plan: 'FREE_TRIAL',
    status: 'TRIALING',
    startedAt: now,
    currentPeriodEnd: new Date(now.getTime() + 10 * DAY_MS),
    trialUsedAt: now,
    canceledAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  } as Subscription;
}

describe('BillingService', () => {
  let prisma: {
    subscription: { findUnique: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; upsert: ReturnType<typeof vi.fn> };
    order: { findUnique: ReturnType<typeof vi.fn>; findFirst: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
    user: { findUnique: ReturnType<typeof vi.fn> };
    $transaction: ReturnType<typeof vi.fn>;
  };
  let mail: { send: ReturnType<typeof vi.fn> };
  let pulse: { ping: ReturnType<typeof vi.fn> };
  let service: BillingService;

  beforeEach(() => {
    prisma = {
      subscription: { findUnique: vi.fn(), update: vi.fn(), create: vi.fn(), upsert: vi.fn() },
      order: { findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
      user: { findUnique: vi.fn() },
      $transaction: vi.fn(async (ops: unknown[]) => ops),
    };
    mail = { send: vi.fn(async () => true) };
    pulse = { ping: vi.fn(async () => undefined) };
    service = new BillingService(
      env(),
      prisma as unknown as PrismaService,
      mail as unknown as MailService,
      pulse as unknown as PaymentsPulse,
    );
  });

  it('publishes the three plans with the agreed prices', () => {
    const codes = service.plans.map((p) => [p.code, p.priceCents]);
    expect(codes).toEqual([
      ['FREE_TRIAL', 0],
      ['MONTHLY', 2700],
      ['ANNUAL', 27000],
    ]);
  });

  it('states the annual traffic budget in the feature list', () => {
    expect(service.plan('ANNUAL').features.join(' ')).toContain('R$ 300,00');
  });

  it('opens a trial that starts at account creation', async () => {
    const createdAt = new Date('2026-11-01T12:00:00.000Z');
    prisma.subscription.findUnique.mockResolvedValue(null);
    prisma.user.findUnique.mockResolvedValue({ createdAt });
    prisma.subscription.create.mockImplementation(async ({ data }: { data: Subscription }) => subscription(data));

    await service.ensure('user-1');

    const created = prisma.subscription.create.mock.calls[0][0].data;
    expect(created.status).toBe('TRIALING');
    expect(created.currentPeriodEnd.getTime()).toBe(createdAt.getTime() + 30 * DAY_MS);
  });

  it('flips an elapsed period to expired on read', async () => {
    const stale = subscription({ currentPeriodEnd: new Date(Date.now() - DAY_MS) });
    prisma.subscription.findUnique.mockResolvedValue(stale);
    prisma.subscription.update.mockResolvedValue(subscription({ status: 'EXPIRED', currentPeriodEnd: stale.currentPeriodEnd }));

    const result = await service.ensure('user-1');

    expect(prisma.subscription.update).toHaveBeenCalledWith({ where: { id: 'sub-1' }, data: { status: 'EXPIRED' } });
    expect(result.status).toBe('EXPIRED');
  });

  it('revokes every entitlement once expired', async () => {
    prisma.subscription.findUnique.mockResolvedValue(subscription({ status: 'EXPIRED' }));
    await expect(service.entitlements('user-1')).resolves.toMatchObject({ maxLinks: 0, aiTrailers: false });
    await expect(service.assertActive('user-1', 'testar')).rejects.toThrow(/plano expirou/i);
  });

  it('blocks a link beyond the plan ceiling and allows one below it', async () => {
    prisma.subscription.findUnique.mockResolvedValue(subscription());
    await expect(service.assertCanAddLink('user-1', 8)).rejects.toThrow(/até 8 redes/);
    await expect(service.assertCanAddLink('user-1', 7)).resolves.toBeUndefined();
  });

  it('never caps links on the annual plan', async () => {
    prisma.subscription.findUnique.mockResolvedValue(subscription({ plan: 'ANNUAL', status: 'ACTIVE' }));
    await expect(service.assertCanAddLink('user-1', 500)).resolves.toBeUndefined();
  });

  it('opens an order with the plan price and the normalised payer key', async () => {
    prisma.subscription.findUnique.mockResolvedValue(subscription());
    prisma.order.findFirst.mockResolvedValue(null);
    prisma.order.findUnique.mockResolvedValue(null);
    prisma.order.create.mockImplementation(async ({ data }: { data: Order }) => ({
      ...data,
      id: 'order-1',
      paidAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    const result = await service.checkout('user-1', { plan: 'MONTHLY', payerName: 'José  da Silva Júnior' });

    const data = prisma.order.create.mock.calls[0][0].data;
    expect(data.amountCents).toBe(2700);
    expect(data.payerKey).toBe('jose silva junior');
    expect(result.instructions.key).toBe('b744f807-8a14-415b-a534-d8cd3d3b3975');
    expect(result.order.reference).toMatch(/^LG-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
    expect(result.instructions.brcode).toContain('540527.00');
    expect(result.instructions.brcode).toContain(result.order.reference.replace('-', ''));
  });

  it('reuses the open order when the same plan is picked again', async () => {
    prisma.subscription.findUnique.mockResolvedValue(subscription());
    prisma.order.findFirst.mockResolvedValue({
      id: 'order-1',
      reference: 'LG-ABCDEF',
      userId: 'user-1',
      plan: 'MONTHLY',
      amountCents: 2700,
      payerName: 'Maria Souza',
      payerKey: 'maria souza',
      status: 'AWAITING_PAYMENT',
      expiresAt: new Date(Date.now() + 3600_000),
      paidAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as Order);

    const result = await service.checkout('user-1', { plan: 'MONTHLY', payerName: 'Maria Souza' });

    expect(prisma.order.create).not.toHaveBeenCalled();
    expect(result.order.reference).toBe('LG-ABCDEF');
  });

  it('activates the plan from the payment date and e-mails the receipt', async () => {
    const paidAt = new Date('2026-11-28T10:00:00.000Z');
    const order = {
      id: 'order-1',
      reference: 'LG-ABCDEF',
      userId: 'user-1',
      plan: 'ANNUAL',
      amountCents: 27000,
      payerName: 'Maria Souza',
      payerKey: 'maria souza',
      status: 'AWAITING_PAYMENT',
      expiresAt: new Date(paidAt.getTime() + 3600_000),
      paidAt: null,
      createdAt: paidAt,
      updatedAt: paidAt,
    } as Order;
    const payment = { receivedAt: paidAt, payerName: 'Maria de Souza', payerDocument: '***.123.456-**' } as Payment;
    prisma.subscription.findUnique.mockResolvedValue(subscription());
    prisma.user.findUnique.mockResolvedValue({ email: 'maria@example.com', name: 'Maria Souza', profile: { username: 'maria' } });

    await service.activate(order, payment);
    await service.welcomeTask;

    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(prisma.subscription.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ plan: 'ANNUAL', status: 'ACTIVE', currentPeriodEnd: new Date(paidAt.getTime() + 365 * DAY_MS) }),
      }),
    );
    const sent = mail.send.mock.calls[0][0];
    expect(sent.to).toBe('maria@example.com');
    expect(sent.subject).toContain('Anual');
    expect(sent.html).toContain('R$ 270,00');
    expect(sent.html).toContain('Maria de Souza');
    expect(sent.html).toContain('LG-ABCDEF');
    expect(sent.text).toContain('loopgate.sylux.com.br/maria');
  });

  it('stacks a renewal on top of the remaining active period', async () => {
    const paidAt = new Date('2026-11-28T10:00:00.000Z');
    const periodEnd = new Date(paidAt.getTime() + 5 * DAY_MS);
    prisma.subscription.findUnique.mockResolvedValue(subscription({ status: 'ACTIVE', plan: 'MONTHLY', currentPeriodEnd: periodEnd }));
    prisma.user.findUnique.mockResolvedValue({ email: 'maria@example.com', name: null, profile: null });
    const order = {
      id: 'order-2',
      reference: 'LG-ZZZZZZ',
      userId: 'user-1',
      plan: 'MONTHLY',
      amountCents: 2700,
      payerName: 'Maria Souza',
      payerKey: 'maria souza',
      status: 'AWAITING_PAYMENT',
      expiresAt: new Date(paidAt.getTime() + 3600_000),
      paidAt: null,
      createdAt: paidAt,
      updatedAt: paidAt,
    } as Order;

    await service.activate(order, { receivedAt: paidAt, payerName: 'Maria Souza', payerDocument: null } as Payment);

    expect(prisma.subscription.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ currentPeriodEnd: new Date(periodEnd.getTime() + 31 * DAY_MS) }),
      }),
    );
  });
});
