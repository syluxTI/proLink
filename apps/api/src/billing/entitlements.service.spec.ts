import type { Ga4Service } from '../analytics/ga4.service.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BillingService } from './billing.service.js';
import { EntitlementsService } from './entitlements.service.js';
import type { AppEnv } from '../config/env.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { MailService } from '../mail/mail.service.js';
import type { PaymentsPulse } from '../payments/payments.pulse.js';
import type { ReferralsService } from '../referrals/referrals.service.js';
import type { CreditsService } from '../credits/credits.service.js';
import type { Order, Subscription } from '../generated/prisma/client.js';

const DAY_MS = 86_400_000;
const TRIAL_DAYS = 7;

function env(): AppEnv {
  return {
    trialDays: TRIAL_DAYS,
    referral: { rewardCents: 2000, rewardPlan: 'MONTHLY' },
    trafficReachPerBrl: 150,
    pix: { key: 'pix-key', receiver: 'LOOPGATE', bank: 'Nubank', city: 'SAO PAULO' },
    payments: { matchWindowMinutes: 5 },
    publicUrl: 'https://loopgate.sylux.com.br',
  } as unknown as AppEnv;
}

function subscription(overrides: Partial<Subscription> = {}): Subscription {
  const startedAt = new Date(Date.now() - DAY_MS);
  return {
    id: 'sub-1',
    userId: 'user-1',
    plan: 'FREE_TRIAL',
    status: 'TRIALING',
    startedAt,
    currentPeriodEnd: new Date(startedAt.getTime() + TRIAL_DAYS * DAY_MS),
    trialUsedAt: startedAt,
    canceledAt: null,
    createdAt: startedAt,
    updatedAt: startedAt,
    ...overrides,
  } as Subscription;
}

function order(overrides: Partial<Order> = {}): Order {
  const createdAt = new Date(Date.now() - 3_600_000);
  return {
    id: 'order-1',
    reference: 'LG-ABCDEF',
    userId: 'user-1',
    kind: 'PLAN',
    plan: 'MONTHLY',
    creditCents: 0,
    amountCents: 2700,
    payerName: 'Maria Souza',
    payerKey: 'maria souza',
    status: 'AWAITING_PAYMENT',
    expiresAt: new Date(Date.now() + 300_000),
    paidAt: null,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  } as Order;
}

describe('EntitlementsService', () => {
  let prisma: {
    subscription: { findUnique: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; upsert: ReturnType<typeof vi.fn> };
    order: { findUnique: ReturnType<typeof vi.fn>; findFirst: ReturnType<typeof vi.fn>; findMany: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
    user: { findUnique: ReturnType<typeof vi.fn> };
    trialGrant: { findUnique: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
    $transaction: ReturnType<typeof vi.fn>;
  };
  let entitlements: EntitlementsService;

  beforeEach(() => {
    prisma = {
      subscription: { findUnique: vi.fn(), update: vi.fn(), create: vi.fn(), upsert: vi.fn() },
      order: { findUnique: vi.fn(), findFirst: vi.fn(async () => null), findMany: vi.fn(async () => []), create: vi.fn(), update: vi.fn() },
      user: { findUnique: vi.fn() },
      trialGrant: {
        findUnique: vi.fn(async () => null),
        create: vi.fn(async ({ data }: { data: { firstGrantedAt: Date } }) => data),
        update: vi.fn(async () => undefined),
      },
      $transaction: vi.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
    };
    const billing = new BillingService(
      env(),
      prisma as unknown as PrismaService,
      { send: vi.fn(async () => true) } as unknown as MailService,
      { ping: vi.fn(async () => undefined) } as unknown as PaymentsPulse,
      { settlePaidOrder: vi.fn(async () => undefined) } as unknown as ReferralsService,
      { earn: vi.fn() } as unknown as CreditsService,
      { enabled: false, purchase: vi.fn(async () => false) } as unknown as Ga4Service,
    );
    entitlements = new EntitlementsService(env(), prisma as unknown as PrismaService, billing);
  });

  it('releases every premium feature while the trial is inside the 7 day window', async () => {
    prisma.subscription.findUnique.mockResolvedValue(subscription());

    const access = await entitlements.state('user-1');

    expect(access.state).toBe('TRIAL_ACTIVE');
    expect(access.premium).toBe(true);
    expect(access.trialDays).toBe(7);
    expect(access.features).toMatchObject({ VISUAL_EDITING: true, AI_MEDIA_EDITING: true, AI_GENERATION: true });
    expect(access.reason).toBeNull();
  });

  it('keeps the trial alive on its last hour and drops it once the 7 days elapse', async () => {
    const startedAt = new Date(Date.now() - TRIAL_DAYS * DAY_MS + 3_600_000);
    prisma.subscription.findUnique.mockResolvedValue(subscription({ startedAt, currentPeriodEnd: new Date(startedAt.getTime() + TRIAL_DAYS * DAY_MS) }));
    await expect(entitlements.state('user-1')).resolves.toMatchObject({ state: 'TRIAL_ACTIVE', premium: true });

    const elapsed = new Date(Date.now() - (TRIAL_DAYS + 1) * DAY_MS);
    const stale = subscription({ startedAt: elapsed, currentPeriodEnd: new Date(elapsed.getTime() + TRIAL_DAYS * DAY_MS) });
    prisma.subscription.findUnique.mockResolvedValue(stale);
    prisma.subscription.update.mockResolvedValue({ ...stale, status: 'EXPIRED' });

    const access = await entitlements.state('user-1');

    expect(prisma.subscription.update).toHaveBeenCalledWith({ where: { id: 'sub-1' }, data: { status: 'EXPIRED' } });
    expect(access.state).toBe('TRIAL_EXPIRED');
    expect(access.premium).toBe(false);
    expect(access.daysLeft).toBe(0);
  });

  it('blocks every premium feature for an expired trial with no subscription', async () => {
    const elapsed = new Date(Date.now() - 20 * DAY_MS);
    const stale = subscription({ startedAt: elapsed, currentPeriodEnd: new Date(elapsed.getTime() + TRIAL_DAYS * DAY_MS), status: 'EXPIRED' });
    prisma.subscription.findUnique.mockResolvedValue(stale);

    await expect(entitlements.can('user-1', 'VISUAL_EDITING')).resolves.toBe(false);
    await expect(entitlements.can('user-1', 'AI_MEDIA_EDITING')).resolves.toBe(false);
    await expect(entitlements.can('user-1', 'AI_GENERATION')).resolves.toBe(false);
    await expect(entitlements.assert('user-1', 'AI_GENERATION')).rejects.toThrow(/teste terminou/i);
  });

  it('never blocks the gallery or the profile background colour', async () => {
    const elapsed = new Date(Date.now() - 20 * DAY_MS);
    prisma.subscription.findUnique.mockResolvedValue(
      subscription({ startedAt: elapsed, currentPeriodEnd: new Date(elapsed.getTime() + TRIAL_DAYS * DAY_MS), status: 'EXPIRED' }),
    );

    await expect(entitlements.can('user-1', 'GALLERY_READ')).resolves.toBe(true);
    await expect(entitlements.can('user-1', 'GALLERY_DOWNLOAD')).resolves.toBe(true);
    await expect(entitlements.can('user-1', 'PROFILE_BACKGROUND_COLOR')).resolves.toBe(true);
    await expect(entitlements.assert('user-1', 'PROFILE_BACKGROUND_COLOR')).resolves.toBeUndefined();

    const access = await entitlements.state('user-1');
    expect(access.features).toMatchObject({ GALLERY_READ: true, GALLERY_DOWNLOAD: true, PROFILE_BACKGROUND_COLOR: true });
  });

  it('releases premium for an active paid subscription', async () => {
    prisma.subscription.findUnique.mockResolvedValue(
      subscription({ plan: 'MONTHLY', status: 'ACTIVE', currentPeriodEnd: new Date(Date.now() + 20 * DAY_MS) }),
    );

    const access = await entitlements.state('user-1');

    expect(access.state).toBe('SUBSCRIPTION_ACTIVE');
    expect(access.premium).toBe(true);
    await expect(entitlements.can('user-1', 'AI_GENERATION')).resolves.toBe(true);
    await expect(entitlements.assert('user-1', 'VISUAL_EDITING')).resolves.toBeUndefined();
  });

  it('does not restart the trial when the user signs in again', async () => {
    const elapsed = new Date(Date.now() - 40 * DAY_MS);
    const stale = subscription({ startedAt: elapsed, currentPeriodEnd: new Date(elapsed.getTime() + TRIAL_DAYS * DAY_MS), status: 'EXPIRED' });
    prisma.subscription.findUnique.mockResolvedValue(stale);

    const first = await entitlements.state('user-1');
    const second = await entitlements.state('user-1');

    expect(prisma.subscription.create).not.toHaveBeenCalled();
    expect(first.currentPeriodEnd).toBe(second.currentPeriodEnd);
    expect(second.premium).toBe(false);
    expect(second.trialUsed).toBe(true);
  });

  it('anchors a missing subscription row to the account creation date instead of granting a fresh trial', async () => {
    const createdAt = new Date(Date.now() - 40 * DAY_MS);
    prisma.subscription.findUnique.mockResolvedValue(null);
    prisma.user.findUnique.mockResolvedValue({ createdAt, email: 'ana@example.com' });
    prisma.subscription.create.mockImplementation(async ({ data }: { data: Subscription }) => subscription(data));

    const access = await entitlements.state('user-1');

    expect(prisma.subscription.create.mock.calls[0][0].data.status).toBe('EXPIRED');
    expect(access.premium).toBe(false);
    expect(new Date(access.currentPeriodEnd).getTime()).toBe(createdAt.getTime() + TRIAL_DAYS * DAY_MS);
  });

  it('reports a pending Pix without releasing anything', async () => {
    const elapsed = new Date(Date.now() - 20 * DAY_MS);
    prisma.subscription.findUnique.mockResolvedValue(
      subscription({ startedAt: elapsed, currentPeriodEnd: new Date(elapsed.getTime() + TRIAL_DAYS * DAY_MS), status: 'EXPIRED' }),
    );
    prisma.order.findFirst.mockResolvedValue(order());

    const access = await entitlements.state('user-1');

    expect(access.state).toBe('PAYMENT_PENDING');
    expect(access.premium).toBe(false);
    expect(access.features.AI_GENERATION).toBe(false);
    await expect(entitlements.assert('user-1', 'AI_MEDIA_EDITING')).rejects.toThrow(/confirmação do seu Pix/i);
  });

  it('reports an unconfirmed payment as rejected and keeps premium locked', async () => {
    const elapsed = new Date(Date.now() - 20 * DAY_MS);
    prisma.subscription.findUnique.mockResolvedValue(
      subscription({ startedAt: elapsed, currentPeriodEnd: new Date(elapsed.getTime() + TRIAL_DAYS * DAY_MS), status: 'EXPIRED' }),
    );
    prisma.order.findFirst.mockResolvedValue(order({ status: 'EXPIRED', expiresAt: new Date(Date.now() - 60_000) }));

    const access = await entitlements.state('user-1');

    expect(access.state).toBe('PAYMENT_REJECTED');
    expect(access.premium).toBe(false);
  });

  it('reports a canceled subscription', async () => {
    prisma.subscription.findUnique.mockResolvedValue(
      subscription({ plan: 'MONTHLY', status: 'CANCELED', canceledAt: new Date(), currentPeriodEnd: new Date(Date.now() - DAY_MS) }),
    );

    const access = await entitlements.state('user-1');

    expect(access.state).toBe('CANCELED');
    expect(access.premium).toBe(false);
  });

  it('reports a lapsed paid subscription as expired', async () => {
    prisma.subscription.findUnique.mockResolvedValue(
      subscription({ plan: 'MONTHLY', status: 'EXPIRED', currentPeriodEnd: new Date(Date.now() - DAY_MS) }),
    );

    await expect(entitlements.state('user-1')).resolves.toMatchObject({ state: 'EXPIRED', premium: false });
  });
});
