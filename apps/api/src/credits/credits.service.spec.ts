import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CreditsService } from './credits.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

type Tx = {
  user: { findUnique: ReturnType<typeof vi.fn>; findUniqueOrThrow: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
  creditEntry: { create: ReturnType<typeof vi.fn> };
  campaign: { update: ReturnType<typeof vi.fn> };
};

describe('CreditsService', () => {
  let tx: Tx;
  let prisma: { user: { findUnique: ReturnType<typeof vi.fn> }; creditEntry: { findMany: ReturnType<typeof vi.fn> }; $transaction: ReturnType<typeof vi.fn> };
  let service: CreditsService;

  beforeEach(() => {
    tx = {
      user: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn() },
      creditEntry: { create: vi.fn(async () => ({ id: 'entry-1' })) },
      campaign: { update: vi.fn() },
    };
    prisma = {
      user: { findUnique: vi.fn() },
      creditEntry: { findMany: vi.fn(async () => []) },
      $transaction: vi.fn((fn: (client: Tx) => Promise<unknown>) => fn(tx)),
    };
    service = new CreditsService(prisma as unknown as PrismaService);
  });

  it('reads the balance split between available and held', async () => {
    prisma.user.findUnique.mockResolvedValue({ trafficCreditCents: 7000, trafficHeldCents: 3000 });

    await expect(service.balance('user-1')).resolves.toMatchObject({
      availableCents: 7000,
      heldCents: 3000,
      totalCents: 10000,
      availableLabel: 'R$ 70,00',
      totalLabel: 'R$ 100,00',
    });
  });

  it('writes an entry when credit comes in', async () => {
    tx.user.update.mockResolvedValue({ trafficCreditCents: 5000, trafficHeldCents: 0 });

    await service.earn('user-1', 'PURCHASE', 5000, { orderId: 'order-1', note: 'LG-ABC' });

    expect(tx.user.update.mock.calls[0][0]).toMatchObject({ data: { trafficCreditCents: { increment: 5000 } } });
    expect(tx.creditEntry.create.mock.calls[0][0].data).toMatchObject({
      kind: 'PURCHASE',
      amountCents: 5000,
      balanceAfter: 5000,
      orderId: 'order-1',
      note: 'LG-ABC',
    });
  });

  it('refuses a hold larger than the available balance', async () => {
    tx.user.findUnique.mockResolvedValue({ trafficCreditCents: 1500 });

    await expect(service.hold('user-1', 2000)).rejects.toThrow(/insuficiente/);
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it('moves credit from available to held and marks the campaign', async () => {
    tx.user.findUnique.mockResolvedValue({ trafficCreditCents: 5000 });
    tx.user.update.mockResolvedValue({ trafficCreditCents: 3000, trafficHeldCents: 2000 });

    const balance = await service.hold('user-1', 2000, { campaignId: 'camp-1' });

    expect(tx.user.update.mock.calls[0][0].data).toMatchObject({
      trafficCreditCents: { decrement: 2000 },
      trafficHeldCents: { increment: 2000 },
    });
    expect(tx.campaign.update.mock.calls[0][0]).toMatchObject({ where: { id: 'camp-1' }, data: { heldCents: { increment: 2000 } } });
    expect(tx.creditEntry.create.mock.calls[0][0].data).toMatchObject({ kind: 'HOLD', amountCents: -2000, heldAfter: 2000 });
    expect(balance).toMatchObject({ availableCents: 3000, heldCents: 2000 });
  });

  it('releases no more than what is held', async () => {
    tx.user.findUnique.mockResolvedValue({ trafficHeldCents: 800 });
    tx.user.update.mockResolvedValue({ trafficCreditCents: 800, trafficHeldCents: 0 });

    await service.release('user-1', 2000, { campaignId: 'camp-1' });

    expect(tx.user.update.mock.calls[0][0].data).toMatchObject({
      trafficCreditCents: { increment: 800 },
      trafficHeldCents: { decrement: 800 },
    });
    expect(tx.campaign.update.mock.calls[0][0].data).toMatchObject({ heldCents: { decrement: 800 } });
  });

  it('spends from the held amount first and only then from the available balance', async () => {
    tx.user.findUnique.mockResolvedValue({ trafficCreditCents: 4000, trafficHeldCents: 1500 });
    tx.user.update.mockResolvedValue({ trafficCreditCents: 3500, trafficHeldCents: 0 });

    await service.spend('user-1', 2000, { campaignId: 'camp-1' });

    expect(tx.user.update.mock.calls[0][0].data).toMatchObject({
      trafficHeldCents: { decrement: 1500 },
      trafficCreditCents: { decrement: 500 },
    });
    expect(tx.campaign.update.mock.calls[0][0].data).toMatchObject({
      spentCents: { increment: 2000 },
      heldCents: { decrement: 1500 },
    });
    expect(tx.creditEntry.create.mock.calls[0][0].data).toMatchObject({ kind: 'SPEND', amountCents: -2000 });
  });

  it('refuses to spend more than the user has', async () => {
    tx.user.findUnique.mockResolvedValue({ trafficCreditCents: 100, trafficHeldCents: 400 });

    await expect(service.spend('user-1', 2000)).rejects.toThrow(/insuficiente/);
    expect(tx.user.update).not.toHaveBeenCalled();
  });
});
