import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReferralsService } from './referrals.service.js';
import type { AppEnv } from '../config/env.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { CreditsService } from '../credits/credits.service.js';
import type { Order, Referral } from '../generated/prisma/client.js';

function env(): AppEnv {
  return {
    publicUrl: 'https://loopgate.sylux.com.br',
    referral: { rewardCents: 2000, rewardPlan: 'MONTHLY' },
    trialDays: 30,
  } as AppEnv;
}

function order(overrides: Partial<Order> = {}): Order {
  return { id: 'order-1', userId: 'guest-1', plan: 'MONTHLY', amountCents: 2700, ...overrides } as Order;
}

function referral(overrides: Partial<Referral> = {}): Referral {
  const now = new Date();
  return {
    id: 'ref-1',
    code: 'ABCD2345',
    hostId: 'host-1',
    guestId: 'guest-1',
    status: 'JOINED',
    visitorKey: 'key',
    rewardCents: 0,
    nudgeCount: 0,
    nudgedAt: null,
    visitedAt: now,
    joinedAt: now,
    convertedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  } as Referral;
}

describe('ReferralsService', () => {
  let prisma: {
    user: { findUnique: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
    referral: { findUnique: ReturnType<typeof vi.fn>; findFirst: ReturnType<typeof vi.fn>; findMany: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
    $transaction: ReturnType<typeof vi.fn>;
  };
  let notifications: { push: ReturnType<typeof vi.fn> };
  let ledger: { earn: ReturnType<typeof vi.fn> };
  let service: ReferralsService;

  beforeEach(() => {
    prisma = {
      user: { findUnique: vi.fn(), update: vi.fn() },
      referral: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
      $transaction: vi.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
    };
    notifications = { push: vi.fn(async () => undefined) };
    ledger = {
      earn: vi.fn(async () => ({
        availableCents: 6000,
        heldCents: 0,
        totalCents: 6000,
        availableLabel: 'R$ 60,00',
        heldLabel: 'R$ 0,00',
        totalLabel: 'R$ 60,00',
      })),
    };
    service = new ReferralsService(
      env(),
      prisma as unknown as PrismaService,
      notifications as unknown as NotificationsService,
      ledger as unknown as CreditsService,
    );
  });

  it('builds the shareable link from the public url', () => {
    expect(service.linkFor('ABCD2345')).toBe('https://loopgate.sylux.com.br/convite/ABCD2345');
  });

  it('prices the reward against the monthly plan', () => {
    expect(service.rewardCents).toBe(2000);
    expect(service.targetPriceCents).toBe(2700);
  });

  it('credits the host when the guest pays the monthly plan', async () => {
    prisma.referral.findUnique.mockResolvedValue({ ...referral(), guest: { name: 'Carlos Eduardo Lima', email: 'c@e.com', avatarUrl: null } });
    prisma.referral.update.mockResolvedValue(referral({ status: 'CONVERTED', rewardCents: 2000 }));

    await service.settlePaidOrder(order());

    expect(ledger.earn).toHaveBeenCalledWith('host-1', 'REFERRAL', 2000, { note: 'referral ref-1' });
    expect(prisma.referral.update.mock.calls[0][0].data).toMatchObject({ status: 'CONVERTED', rewardCents: 2000 });
    expect(notifications.push).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'host-1',
        type: 'REFERRAL_CONVERTED',
        params: expect.objectContaining({ name: 'Carlos L.', reward: 'R$ 20,00', balance: 'R$ 60,00' }),
      }),
    );
  });

  it('pays nothing for a plan outside the reward plan', async () => {
    await service.settlePaidOrder(order({ plan: 'ANNUAL' }));
    expect(prisma.referral.findUnique).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('never pays the same referral twice', async () => {
    prisma.referral.findUnique.mockResolvedValue({ ...referral({ status: 'CONVERTED' }), guest: null });
    await service.settlePaidOrder(order());
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(notifications.push).not.toHaveBeenCalled();
  });

  it('ignores a paid order from someone who was not invited', async () => {
    prisma.referral.findUnique.mockResolvedValue(null);
    await service.settlePaidOrder(order());
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('turns a tracked visit into a joined referral and warns the host', async () => {
    prisma.referral.findUnique.mockResolvedValue(null);
    prisma.user.findUnique.mockImplementation(async ({ where }: { where: { id?: string; referralCode?: string } }) =>
      where.referralCode ? { id: 'host-1', deletedAt: null } : { name: 'Carlos Eduardo Lima', email: 'c@e.com', avatarUrl: null },
    );
    prisma.referral.findFirst.mockResolvedValue({ id: 'ref-1' });
    prisma.referral.update.mockResolvedValue(referral());

    await service.attachGuest('guest-1', 'abcd2345', { ip: '1.2.3.4', userAgent: 'test' });

    expect(prisma.referral.update.mock.calls[0][0].data).toMatchObject({ guestId: 'guest-1', status: 'JOINED' });
    expect(notifications.push).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'host-1', type: 'REFERRAL_JOINED', params: expect.objectContaining({ name: 'Carlos L.' }) }),
    );
  });

  it('refuses to credit a referral the guest created for themselves', async () => {
    prisma.referral.findUnique.mockResolvedValue(null);
    prisma.user.findUnique.mockResolvedValue({ id: 'guest-1', deletedAt: null });

    await service.attachGuest('guest-1', 'abcd2345', {});

    expect(prisma.referral.create).not.toHaveBeenCalled();
    expect(prisma.referral.update).not.toHaveBeenCalled();
  });

  it('keeps the first referral when the guest already has one', async () => {
    prisma.referral.findUnique.mockResolvedValue({ id: 'ref-0' });
    await service.attachGuest('guest-1', 'abcd2345', {});
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.referral.create).not.toHaveBeenCalled();
  });
});
