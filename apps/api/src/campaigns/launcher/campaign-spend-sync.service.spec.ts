import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { CampaignSpendSyncService, SYNC_INTERVAL_MS } from './campaign-spend-sync.service.js';
import type { CampaignLauncherService } from './campaign-launcher.service.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { CreditsService } from '../../credits/credits.service.js';
import type { MetaService } from '../../meta/meta.service.js';
import type { AdsService } from '../../ads/ads.service.js';

type Row = Record<string, unknown>;

function callsOf(fn: unknown): Row[][] {
  return (fn as { mock: { calls: Row[][] } }).mock.calls;
}

function metaTotals(overrides: Row = {}): Row {
  return {
    campaignId: 'meta-campaign',
    rows: [],
    empty: false,
    totals: { impressions: 1000, reach: 800, clicks: 40, spendCents: 2500, uniqueClicks: 35, ...overrides },
  };
}

function adsTotals(overrides: Row = {}): Row {
  return {
    customerId: '1234567890',
    startDate: '2026-12-26',
    endDate: '2026-12-28',
    granularity: 'TOTAL',
    reachAvailable: true,
    totals: { impressions: 500, clicks: 20, costMicros: 10_000_000, costCents: 1000, reach: 420, ...overrides },
    rows: [{ status: 'ENABLED' }],
  };
}

function campaignRow(overrides: Row = {}): Row {
  return {
    id: 'camp-1',
    userId: 'user-1',
    budgetCents: 30000,
    heldCents: 30000,
    spentCents: 0,
    startsAt: new Date('2026-12-26T03:00:00Z'),
    endsAt: new Date('2027-01-10T03:00:00Z'),
    timezone: 'America/Sao_Paulo',
    status: 'RUNNING',
    lastSyncedAt: null,
    ...overrides,
  };
}

function channelRow(overrides: Row = {}): Row {
  return {
    id: 'ch-meta',
    channel: 'INSTAGRAM',
    launchStatus: 'LIVE',
    externalCampaignId: 'meta-campaign',
    externalAccountId: 'act_12345678',
    spentCents: 0,
    impressions: 0,
    reach: 0,
    clicks: 0,
    externalStatus: 'ACTIVE',
    lastSyncedAt: null,
    ...overrides,
  };
}

function harness(channels: Row[] = [channelRow()], campaign: Row = campaignRow()) {
  const channelRows = channels.map((row) => ({ ...row }));
  const camp: Row = { ...campaign };

  const prisma = {
    campaign: {
      findUniqueOrThrow: vi.fn(async () => ({ ...camp, channels: channelRows })),
      findMany: vi.fn(async () => [{ id: 'camp-1' }]),
      update: vi.fn(async ({ data }: { data: Row }) => {
        Object.assign(camp, data);
        return camp;
      }),
    },
    campaignChannel: {
      update: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
        const row = channelRows.find((item) => item['id'] === where['id']);
        if (row) Object.assign(row, data);
        return row;
      }),
      updateMany: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
        const hit = channelRows.filter((row) => Object.entries(where).every(([key, value]) => row[key] === value));
        for (const row of hit) Object.assign(row, data);
        return { count: hit.length };
      }),
    },
  };

  const credits = {
    balance: vi.fn(async () => ({
      availableCents: 0,
      heldCents: Number(camp['heldCents']),
      totalCents: Number(camp['heldCents']),
      availableLabel: '',
      heldLabel: '',
      totalLabel: '',
    })),
    spend: vi.fn(async (_userId: string, amountCents: number) => {
      camp['spentCents'] = Number(camp['spentCents']) + amountCents;
      camp['heldCents'] = Math.max(0, Number(camp['heldCents']) - amountCents);
      return undefined;
    }),
  };

  const meta = { campaignInsights: vi.fn(async () => metaTotals()) };
  const ads = { metrics: vi.fn(async () => adsTotals()) };
  const launcher = { finish: vi.fn(async () => true) };

  const service = new CampaignSpendSyncService(
    prisma as unknown as PrismaService,
    credits as unknown as CreditsService,
    meta as unknown as MetaService,
    ads as unknown as AdsService,
    launcher as unknown as CampaignLauncherService,
  );

  return { service, prisma, credits, meta, ads, launcher, channelRows, camp };
}

const NOW = new Date('2026-12-28T12:00:00Z');

describe('CampaignSpendSyncService', () => {
  it('writes the channel metrics and debits the ledger with the delta', async () => {
    const { service, credits, channelRows, camp } = harness();

    const result = await service.syncCampaign('camp-1', NOW);

    expect(result.channels[0]).toMatchObject({ reportedCents: 2500, knownCents: 0, deltaCents: 2500, debitedCents: 2500 });
    expect(credits.spend).toHaveBeenCalledWith('user-1', 2500, {
      campaignId: 'camp-1',
      note: 'spend sync INSTAGRAM acumulado 2500',
    });
    expect(channelRows[0]).toMatchObject({ spentCents: 2500, impressions: 1000, reach: 800, clicks: 40 });
    expect(camp['lastSyncedAt']).toEqual(NOW);
  });

  it('debits only the new slice when the platform reports an accumulated total', async () => {
    const { service, credits } = harness([channelRow({ spentCents: 2000 })]);

    const result = await service.syncCampaign('camp-1', NOW);

    expect(result.channels[0]).toMatchObject({ deltaCents: 500, debitedCents: 500 });
    expect(credits.spend).toHaveBeenCalledWith('user-1', 500, expect.anything());
  });

  it('never debits twice when the sweep runs again with the same accumulated total', async () => {
    const { service, credits, channelRows } = harness();

    await service.syncCampaign('camp-1', NOW);
    await service.syncCampaign('camp-1', NOW);

    expect(credits.spend).toHaveBeenCalledTimes(1);
    expect(channelRows[0]['spentCents']).toBe(2500);
  });

  it('skips the debit when another sweep already claimed the same delta', async () => {
    const { service, prisma, credits } = harness();
    prisma.campaignChannel.updateMany.mockResolvedValueOnce({ count: 0 });

    const result = await service.syncCampaign('camp-1', NOW);

    expect(result.channels[0]).toMatchObject({ deltaCents: 2500, debitedCents: 0, skipped: true });
    expect(credits.spend).not.toHaveBeenCalled();
  });

  it('gives the claimed delta back when the ledger refuses the debit', async () => {
    const { service, credits, channelRows } = harness();
    credits.spend.mockRejectedValueOnce(new BadRequestException('Crédito de tráfego insuficiente.'));

    const result = await service.syncCampaign('camp-1', NOW);

    expect(result.channels[0]).toMatchObject({ debitedCents: 0, skipped: true });
    expect(String(result.channels[0]?.error)).toContain('insuficiente');
    expect(channelRows[0]['spentCents']).toBe(0);
  });

  it('never debits a negative delta when the platform revises the total downwards', async () => {
    const { service, credits, channelRows } = harness([channelRow({ spentCents: 4000 })]);

    const result = await service.syncCampaign('camp-1', NOW);

    expect(result.channels[0]).toMatchObject({ deltaCents: 0, debitedCents: 0 });
    expect(credits.spend).not.toHaveBeenCalled();
    expect(channelRows[0]['spentCents']).toBe(4000);
  });

  it('clamps the debit to the credit that is left and records the overspend', async () => {
    const { service, credits } = harness([channelRow()], campaignRow({ heldCents: 1000, budgetCents: 1000 }));

    const result = await service.syncCampaign('camp-1', NOW);

    expect(result.channels[0]).toMatchObject({ deltaCents: 2500, debitedCents: 1000 });
    expect(credits.spend).toHaveBeenCalledWith('user-1', 1000, expect.anything());
  });

  it('reads insights per platform with the dates in the campaign timezone', async () => {
    const { service, meta, ads } = harness([
      channelRow(),
      channelRow({ id: 'ch-google', channel: 'GOOGLE_ADS', externalCampaignId: '777', externalAccountId: '1234567890' }),
    ]);

    await service.syncCampaign('camp-1', NOW);

    expect(meta.campaignInsights).toHaveBeenCalledWith('meta-campaign', { since: '2026-12-26', until: '2026-12-28' });
    expect(ads.metrics).toHaveBeenCalledWith({
      campaignId: '777',
      customerId: '1234567890',
      startDate: '2026-12-26',
      endDate: '2026-12-28',
      granularity: 'TOTAL',
    });
  });

  it('adds up the two platforms in the same pass', async () => {
    const { service, credits } = harness([
      channelRow(),
      channelRow({ id: 'ch-google', channel: 'GOOGLE_ADS', externalCampaignId: '777' }),
    ]);

    const result = await service.syncCampaign('camp-1', NOW);

    expect(result.debitedCents).toBe(3500);
    expect(credits.spend).toHaveBeenCalledTimes(2);
  });

  it('keeps going when one platform fails and records the reason', async () => {
    const { service, meta, credits } = harness([
      channelRow(),
      channelRow({ id: 'ch-google', channel: 'GOOGLE_ADS', externalCampaignId: '777' }),
    ]);
    meta.campaignInsights.mockRejectedValueOnce(new Error('A Meta aplicou limite de requisições'));

    const result = await service.syncCampaign('camp-1', NOW);

    expect(result.channels[0]).toMatchObject({ skipped: true });
    expect(String(result.channels[0]?.error)).toContain('limite');
    expect(result.debitedCents).toBe(1000);
    expect(credits.spend).toHaveBeenCalledTimes(1);
  });

  it('pauses and finishes the campaign on its own when the spend reaches the reserve', async () => {
    const { service, launcher } = harness([channelRow()], campaignRow({ budgetCents: 2500, heldCents: 2500 }));

    const result = await service.syncCampaign('camp-1', NOW);

    expect(result.exhausted).toBe(true);
    expect(result.finished).toBe(true);
    expect(launcher.finish).toHaveBeenCalledWith('camp-1', 'budget');
  });

  it('leaves the campaign alone while there is reserve left', async () => {
    const { service, launcher } = harness();

    const result = await service.syncCampaign('camp-1', NOW);

    expect(result.exhausted).toBe(false);
    expect(launcher.finish).not.toHaveBeenCalled();
  });

  it('only picks campaigns whose last sync is older than the interval', async () => {
    const { service, prisma } = harness();

    await service.sweep(NOW);

    expect(callsOf(prisma.campaign.findMany)[0]?.[0]).toMatchObject({
      where: {
        status: { in: ['RUNNING', 'PAUSED'] },
        OR: [{ lastSyncedAt: null }, { lastSyncedAt: { lte: new Date(NOW.getTime() - SYNC_INTERVAL_MS) } }],
      },
    });
  });

  it('reports what the sweep did', async () => {
    const { service } = harness();

    const report = await service.sweep(NOW);

    expect(report).toMatchObject({ campaigns: 1, debitedCents: 2500, finished: 0 });
  });
});
