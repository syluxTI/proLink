import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CampaignsService } from './campaigns.service.js';
import type { CreditsService } from '../credits/credits.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { RendersService } from '../renders/renders.service.js';
import type { CampaignLauncherService } from './launcher/campaign-launcher.service.js';
import type { CampaignReportService } from './launcher/campaign-report.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { AppEnv } from '../config/env.js';

type PrismaMock = {
  campaign: {
    findFirst: ReturnType<typeof vi.fn>;
    findMany: ReturnType<typeof vi.fn>;
    findUnique: ReturnType<typeof vi.fn>;
    findUniqueOrThrow: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
  };
};

const CHANNELS = [
  { channel: 'GOOGLE_ADS', active: true, objective: 'TRAFFIC', interests: ['business'], utm: true, utmCampaign: null, ga4Id: null, googleAdsId: null, metaPixelId: null },
];

function campaignRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'camp-1',
    status: 'REVIEW',
    videoLinkId: null,
    budgetCents: 5000,
    heldCents: 5000,
    spentCents: 0,
    city: 'São Paulo',
    region: null,
    radiusKm: 25,
    language: 'pt',
    ageMin: 25,
    ageMax: 45,
    adCopy: 'Conheça a minha página',
    aiCopyAllowed: false,
    authorizedAt: new Date('2026-12-20T09:00:00Z'),
    authorizationVersion: 'v1',
    startsAt: new Date('2026-12-26T00:00:00Z'),
    endsAt: new Date('2027-01-10T00:00:00Z'),
    reviewNote: null,
    submittedAt: new Date('2026-12-20T10:00:00Z'),
    reviewedAt: null,
    createdAt: new Date('2026-12-19T10:00:00Z'),
    updatedAt: new Date('2026-12-20T10:00:00Z'),
    channels: CHANNELS,
    user: {
      id: 'user-1',
      name: 'Ana',
      email: 'ana@example.com',
      avatarUrl: null,
      trafficCreditCents: 1000,
      trafficHeldCents: 5000,
      profile: { username: 'ana', displayName: 'Ana Souza' },
    },
    ...overrides,
  };
}

describe('CampaignsService review', () => {
  let prisma: PrismaMock;
  let credits: { release: ReturnType<typeof vi.fn>; hold: ReturnType<typeof vi.fn>; balance: ReturnType<typeof vi.fn> };
  let notifications: { push: ReturnType<typeof vi.fn> };
  let renders: { enqueueForCampaign: ReturnType<typeof vi.fn> };
  let launcher: { enqueueForCampaign: ReturnType<typeof vi.fn>; dequeueForCampaign: ReturnType<typeof vi.fn> };
  let service: CampaignsService;

  beforeEach(() => {
    prisma = {
      campaign: {
        findFirst: vi.fn(async () => campaignRow()),
        findMany: vi.fn(async () => [campaignRow()]),
        findUnique: vi.fn(),
        findUniqueOrThrow: vi.fn(async () => campaignRow()),
        update: vi.fn(async () => campaignRow()),
        updateMany: vi.fn(async () => ({ count: 1 })),
      },
    };
    credits = {
      release: vi.fn(async () => undefined),
      hold: vi.fn(async () => undefined),
      balance: vi.fn(async () => ({ availableCents: 100000 })),
    };
    notifications = { push: vi.fn(async () => undefined) };
    renders = { enqueueForCampaign: vi.fn(async () => []) };
    launcher = { enqueueForCampaign: vi.fn(async () => 1), dequeueForCampaign: vi.fn(async () => 1) };
    service = new CampaignsService(
      prisma as unknown as PrismaService,
      credits as unknown as CreditsService,
      notifications as unknown as NotificationsService,
      renders as unknown as RendersService,
      launcher as unknown as CampaignLauncherService,
      { forOwner: vi.fn() } as unknown as CampaignReportService,
      { trafficMinCampaignCents: 5000 } as AppEnv,
    );
  });

  it('lists the campaigns waiting for review with the advertiser attached', async () => {
    const [item] = await service.pendingReview();

    expect(prisma.campaign.findMany.mock.calls[0][0]).toMatchObject({ where: { status: 'REVIEW' } });
    expect(item).toMatchObject({
      id: 'camp-1',
      budgetLabel: 'R$ 50,00',
      user: { email: 'ana@example.com', username: 'ana', availableLabel: 'R$ 10,00' },
    });
  });

  it('moves an approved campaign to SCHEDULED without touching the hold', async () => {
    prisma.campaign.findUniqueOrThrow.mockResolvedValue(campaignRow({ status: 'SCHEDULED' }));

    await service.approve('admin-1', 'camp-1');

    expect(prisma.campaign.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 'camp-1', status: 'REVIEW' },
      data: { status: 'SCHEDULED', reviewedById: 'admin-1' },
    });
    expect(credits.release).not.toHaveBeenCalled();
  });

  it('puts the approved campaign in the render queue and in the launch queue', async () => {
    prisma.campaign.findUniqueOrThrow.mockResolvedValue(campaignRow({ status: 'SCHEDULED' }));

    await service.approve('admin-1', 'camp-1');

    expect(renders.enqueueForCampaign).toHaveBeenCalledWith('camp-1');
    expect(launcher.enqueueForCampaign).toHaveBeenCalledWith('camp-1');
  });

  it('tells the advertiser when the campaign is approved', async () => {
    prisma.campaign.findUniqueOrThrow
      .mockResolvedValueOnce({ userId: 'user-1', budgetCents: 5000 })
      .mockResolvedValueOnce(campaignRow({ status: 'SCHEDULED' }));

    await service.approve('admin-1', 'camp-1');

    expect(notifications.push).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        type: 'CAMPAIGN_APPROVED',
        titleKey: 'notify.campaignApproved.title',
        bodyKey: 'notify.campaignApproved.body',
        campaignId: 'camp-1',
      }),
    );
  });

  it('sends the rejection reason to the advertiser', async () => {
    prisma.campaign.findUniqueOrThrow
      .mockResolvedValueOnce({ userId: 'user-1', heldCents: 5000 })
      .mockResolvedValueOnce(campaignRow({ status: 'REJECTED', heldCents: 0, reviewNote: 'fora da política' }));

    await service.reject('admin-1', 'camp-1', 'fora da política');

    expect(notifications.push).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        type: 'CAMPAIGN_REJECTED',
        bodyKey: 'notify.campaignRejected.body',
        params: { reason: 'fora da política', refund: 'R$ 50,00' },
        campaignId: 'camp-1',
      }),
    );
  });

  it('rejects with a reason and gives the held credit back once', async () => {
    prisma.campaign.findUniqueOrThrow
      .mockResolvedValueOnce({ userId: 'user-1', heldCents: 5000 })
      .mockResolvedValueOnce(campaignRow({ status: 'REJECTED', heldCents: 0, reviewNote: 'fora da política' }));

    const result = await service.reject('admin-1', 'camp-1', 'fora da política');

    expect(prisma.campaign.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 'camp-1', status: 'REVIEW' },
      data: { status: 'REJECTED', reviewNote: 'fora da política' },
    });
    expect(credits.release).toHaveBeenCalledWith('user-1', 5000, { campaignId: 'camp-1', note: 'campaign rejected' });
    expect(result.reviewNote).toBe('fora da política');
  });

  it('refuses to review a campaign that already left the queue and never refunds twice', async () => {
    prisma.campaign.updateMany.mockResolvedValue({ count: 0 });
    prisma.campaign.findUnique.mockResolvedValue({ status: 'REJECTED' });

    await expect(service.reject('admin-1', 'camp-1', 'motivo qualquer')).rejects.toThrow(/saiu da análise/);
    expect(credits.release).not.toHaveBeenCalled();
  });

  it('answers not found when the campaign does not exist', async () => {
    prisma.campaign.updateMany.mockResolvedValue({ count: 0 });
    prisma.campaign.findUnique.mockResolvedValue(null);

    await expect(service.approve('admin-1', 'camp-1')).rejects.toThrow(/não encontrada/);
  });

  it('holds the budget and sends a complete briefing to review', async () => {
    await service.submit('user-1');

    expect(credits.hold).toHaveBeenCalledWith('user-1', 5000, { campaignId: 'camp-1', note: 'campaign submitted' });
    expect(prisma.campaign.update.mock.calls[0][0]).toMatchObject({ data: { status: 'REVIEW' } });
  });

  it('refuses to submit a campaign without the ad serving authorization', async () => {
    prisma.campaign.findFirst.mockResolvedValue(campaignRow({ authorizedAt: null, authorizationVersion: null }));

    await expect(service.submit('user-1')).rejects.toThrow(/autorização de veiculação/);
    expect(credits.hold).not.toHaveBeenCalled();
  });

  it('refuses an authorization accepted on an older version of the text', async () => {
    prisma.campaign.findFirst.mockResolvedValue(campaignRow({ authorizationVersion: 'v0' }));

    await expect(service.submit('user-1')).rejects.toThrow(/autorização de veiculação/);
    expect(credits.hold).not.toHaveBeenCalled();
  });

  it('refuses to submit without a place to run the ads', async () => {
    prisma.campaign.findFirst.mockResolvedValue(campaignRow({ city: null, region: null, radiusKm: null }));

    await expect(service.submit('user-1')).rejects.toThrow(/cidade com o raio/);
  });

  it('refuses to submit without a running period', async () => {
    prisma.campaign.findFirst.mockResolvedValue(campaignRow({ startsAt: null, endsAt: null }));

    await expect(service.submit('user-1')).rejects.toThrow(/período de veiculação/);
  });

  it('refuses to submit with neither an ad copy nor permission for the AI to write it', async () => {
    prisma.campaign.findFirst.mockResolvedValue(campaignRow({ adCopy: '   ', aiCopyAllowed: false }));

    await expect(service.submit('user-1')).rejects.toThrow(/texto do anúncio/);
  });

  it('accepts a briefing where the AI is allowed to write the copy', async () => {
    prisma.campaign.findFirst.mockResolvedValue(campaignRow({ adCopy: null, aiCopyAllowed: true }));

    await expect(service.submit('user-1')).resolves.toMatchObject({ id: 'camp-1' });
  });
});
