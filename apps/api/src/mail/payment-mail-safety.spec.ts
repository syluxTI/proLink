import type { Ga4Service } from '../analytics/ga4.service.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BillingService } from '../billing/billing.service.js';
import type { AppEnv } from '../config/env.js';
import type { CreditsService } from '../credits/credits.service.js';
import type { Order, Payment } from '../generated/prisma/client.js';
import type { PaymentsPulse } from '../payments/payments.pulse.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { ReferralsService } from '../referrals/referrals.service.js';
import type { MailService } from './mail.service.js';

const PAID_AT = new Date('2026-12-01T12:00:00.000Z');

function env(): AppEnv {
  return {
    publicUrl: 'https://loopgate.sylux.com.br',
    trialDays: 7,
    referral: { rewardCents: 2000, rewardPlan: 'MONTHLY' },
    pix: { bank: 'Nubank', city: 'Sao Paulo' },
    mail: { driver: 'log', from: 'LoopGate <no-reply@sylux.com.br>', smtp: { port: 2525, secure: false } },
  } as unknown as AppEnv;
}

function order(): Order {
  return {
    id: 'order-1',
    reference: 'LG-ABCDEF',
    userId: 'user-1',
    kind: 'SUBSCRIPTION',
    plan: 'MONTHLY',
    amountCents: 2700,
    creditCents: 0,
    payerName: 'Maria Souza',
    payerKey: 'maria souza',
    status: 'AWAITING_PAYMENT',
    expiresAt: new Date(PAID_AT.getTime() + 3600_000),
    paidAt: null,
    createdAt: PAID_AT,
    updatedAt: PAID_AT,
  } as unknown as Order;
}

function payment(): Payment {
  return { receivedAt: PAID_AT, payerName: 'Maria Souza', payerDocument: null } as Payment;
}

describe('paid plan release never depends on the welcome e-mail', () => {
  let prisma: {
    subscription: { findUnique: ReturnType<typeof vi.fn>; upsert: ReturnType<typeof vi.fn> };
    order: { update: ReturnType<typeof vi.fn> };
    user: { findUnique: ReturnType<typeof vi.fn> };
    $transaction: ReturnType<typeof vi.fn>;
  };
  let mail: { send: ReturnType<typeof vi.fn> };
  let service: BillingService;

  beforeEach(() => {
    prisma = {
      subscription: { findUnique: vi.fn(async () => null), upsert: vi.fn(async () => undefined) },
      order: { update: vi.fn(async () => undefined) },
      user: {
        findUnique: vi.fn(async () => ({ email: 'maria@example.com', name: 'Maria Souza', profile: { username: 'maria' } })),
      },
      $transaction: vi.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
    };
    mail = { send: vi.fn(async () => true) };
    service = new BillingService(
      env(),
      prisma as unknown as PrismaService,
      mail as unknown as MailService,
      { ping: vi.fn(async () => undefined) } as unknown as PaymentsPulse,
      { settlePaidOrder: vi.fn(async () => undefined) } as unknown as ReferralsService,
      { earn: vi.fn() } as unknown as CreditsService,
      { enabled: false, purchase: vi.fn(async () => false) } as unknown as Ga4Service,
    );
  });

  it('activates the subscription even when the mail driver reports a failure', async () => {
    mail.send.mockResolvedValue(false);

    await expect(service.activate(order(), payment())).resolves.toBeUndefined();
    await expect(service.welcomeTask).resolves.toBeUndefined();

    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(prisma.subscription.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: expect.objectContaining({ status: 'ACTIVE' }) }),
    );
  });

  it('activates the subscription even when the mail driver throws', async () => {
    mail.send.mockRejectedValue(new Error('Resend answered HTTP 500'));

    await expect(service.activate(order(), payment())).resolves.toBeUndefined();
    await expect(service.welcomeTask).resolves.toBeUndefined();

    expect(prisma.subscription.upsert).toHaveBeenCalledOnce();
  });

  it('activates the subscription even when the recipient lookup fails', async () => {
    prisma.user.findUnique.mockRejectedValue(new Error('connection terminated unexpectedly'));

    await expect(service.activate(order(), payment())).resolves.toBeUndefined();
    await expect(service.welcomeTask).resolves.toBeUndefined();

    expect(prisma.subscription.upsert).toHaveBeenCalledOnce();
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('commits the plan before the e-mail is attempted', async () => {
    const calls: string[] = [];
    prisma.$transaction.mockImplementation(async (ops: Promise<unknown>[]) => {
      calls.push('transaction');
      return Promise.all(ops);
    });
    mail.send.mockImplementation(async () => {
      calls.push('mail');
      return true;
    });

    await service.activate(order(), payment());
    await service.welcomeTask;

    expect(calls).toEqual(['transaction', 'mail']);
  });
});
