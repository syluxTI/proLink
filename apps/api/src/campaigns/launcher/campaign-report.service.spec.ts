import { describe, expect, it, vi } from 'vitest';
import { CampaignReportService, figuresOf } from './campaign-report.service.js';
import type { PrismaService } from '../../prisma/prisma.service.js';

type Row = Record<string, unknown>;

function callsOf(fn: unknown): Row[][] {
  return (fn as { mock: { calls: Row[][] } }).mock.calls;
}

function channel(overrides: Row = {}): Row {
  return {
    channel: 'INSTAGRAM',
    active: true,
    objective: 'TRAFFIC',
    launchStatus: 'LIVE',
    externalStatus: 'ACTIVE',
    externalCampaignId: 'meta-campaign',
    externalAdSetId: 'meta-adset',
    externalCreativeId: 'meta-creative',
    externalAdId: 'meta-ad',
    launchError: null,
    launchedAt: new Date('2026-12-26T12:00:00Z'),
    lastSyncedAt: new Date('2026-12-28T12:00:00Z'),
    impressions: 10000,
    reach: 7000,
    clicks: 250,
    spentCents: 5000,
    ...overrides,
  };
}

function harness(row: Row | null) {
  const prisma = { campaign: { findFirst: vi.fn(async () => row) } };
  const service = new CampaignReportService(prisma as unknown as PrismaService);
  return { service, prisma };
}

function campaign(overrides: Row = {}): Row {
  return {
    id: 'camp-1',
    status: 'RUNNING',
    budgetCents: 30000,
    heldCents: 24000,
    spentCents: 6000,
    startsAt: new Date('2026-12-26T03:00:00Z'),
    endsAt: new Date('2027-01-10T03:00:00Z'),
    timezone: 'America/Sao_Paulo',
    launchedAt: new Date('2026-12-26T12:00:00Z'),
    lastSyncedAt: new Date('2026-12-28T12:00:00Z'),
    channels: [channel(), channel({ channel: 'GOOGLE_ADS', impressions: 5000, reach: 0, clicks: 50, spentCents: 1000 })],
    ...overrides,
  };
}

describe('figuresOf', () => {
  it('derives CPM, CPC and CTR', () => {
    const figures = figuresOf({ impressions: 10000, reach: 7000, clicks: 250, spentCents: 5000 });
    expect(figures).toMatchObject({ cpmCents: 500, cpcCents: 20, spentLabel: 'R$ 50,00', cpmLabel: 'R$ 5,00', cpcLabel: 'R$ 0,20' });
    expect(figures.ctr).toBeCloseTo(2.5);
  });

  it('never divides by zero', () => {
    expect(figuresOf({ impressions: 0, reach: 0, clicks: 0, spentCents: 0 })).toMatchObject({ cpmCents: 0, cpcCents: 0, ctr: 0 });
  });
});

describe('CampaignReportService', () => {
  it('reports the totals and every channel of the campaign', async () => {
    const { service } = harness(campaign());

    const report = await service.forOwner('user-1', 'camp-1');

    expect(report).toMatchObject({
      campaignId: 'camp-1',
      status: 'RUNNING',
      budgetLabel: 'R$ 300,00',
      heldLabel: 'R$ 240,00',
      remainingCents: 24000,
      impressions: 15000,
      reach: 7000,
      clicks: 300,
      spentCents: 6000,
      timezone: 'America/Sao_Paulo',
    });
    expect(report.cpmCents).toBe(400);
    expect(report.cpcCents).toBe(20);
    expect(report.channels).toHaveLength(2);
    expect(report.channels[0]).toMatchObject({ channel: 'INSTAGRAM', platform: 'meta', cpmCents: 500, cpcCents: 20 });
    expect(report.channels[1]).toMatchObject({ channel: 'GOOGLE_ADS', platform: 'google', cpmCents: 200, cpcCents: 20 });
  });

  it('shows the launch error so the advertiser knows why nothing is running', async () => {
    const { service } = harness(
      campaign({
        status: 'SCHEDULED',
        channels: [channel({ launchStatus: 'FAILED', launchError: 'CUSTOMER_NOT_ENABLED', externalCampaignId: null, impressions: 0, reach: 0, clicks: 0, spentCents: 0 })],
      }),
    );

    const report = await service.forOwner('user-1', 'camp-1');

    expect(report.channels[0]).toMatchObject({ launchStatus: 'FAILED', launchError: 'CUSTOMER_NOT_ENABLED' });
    expect(report.spentCents).toBe(0);
  });

  it('scopes the query to the owner of the campaign', async () => {
    const { service, prisma } = harness(campaign());

    await service.forOwner('user-1', 'camp-1');

    expect(callsOf(prisma.campaign.findFirst)[0]?.[0]).toMatchObject({ where: { id: 'camp-1', userId: 'user-1' } });
  });

  it('refuses a campaign that is not the caller own', async () => {
    const { service } = harness(null);

    await expect(service.forOwner('user-2', 'camp-1')).rejects.toThrow('Campanha não encontrada.');
  });
});
