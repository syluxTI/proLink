import { BadRequestException, ForbiddenException, HttpException, HttpStatus } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { CampaignLauncherService, MAX_LAUNCH_ATTEMPTS, launchRetryDelayMs, launchRetryable } from './campaign-launcher.service.js';
import { LaunchPreconditionError, YOUTUBE_UNSUPPORTED, adCopyOf, type CampaignBriefing } from './launch.plan.js';
import type { CampaignCopyService, CopyBriefing } from './campaign-copy.service.js';
import { MetaNotConfiguredException } from '../../meta/meta.errors.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import type { NotificationsService } from '../../notifications/notifications.service.js';
import type { CreditsService } from '../../credits/credits.service.js';
import type { MetaService } from '../../meta/meta.service.js';
import type { AdsService } from '../../ads/ads.service.js';
import type { MetaTargetingResolver } from './meta-targeting.resolver.js';
import type { AppEnv } from '../../config/env.js';

type Row = Record<string, unknown>;

function callsOf(fn: unknown): Row[][] {
  return (fn as { mock: { calls: Row[][] } }).mock.calls;
}

function matches(row: Row, where: Row): boolean {
  for (const [key, cond] of Object.entries(where)) {
    if (key === 'campaign' || key === 'OR') continue;
    const value = row[key];
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
      const test = cond as Record<string, unknown>;
      if ('in' in test && !(test['in'] as unknown[]).includes(value)) return false;
      if ('notIn' in test && (test['notIn'] as unknown[]).includes(value)) return false;
      if ('not' in test && value === test['not']) return false;
      if ('lte' in test && !(Number(value) <= Number(test['lte']))) return false;
      if ('lt' in test && !(Number(value) < Number(test['lt']))) return false;
      continue;
    }
    if (value !== cond) return false;
  }
  return true;
}

function apply(row: Row, data: Row): void {
  for (const [key, value] of Object.entries(data)) {
    if (value !== null && typeof value === 'object' && !(value instanceof Date) && 'increment' in (value as Row)) {
      row[key] = Number(row[key] ?? 0) + Number((value as Row)['increment']);
      continue;
    }
    if (value !== null && typeof value === 'object' && !(value instanceof Date) && 'decrement' in (value as Row)) {
      row[key] = Number(row[key] ?? 0) - Number((value as Row)['decrement']);
      continue;
    }
    row[key] = value;
  }
}

function campaignRow(overrides: Row = {}): Row {
  return {
    id: 'camp-1',
    userId: 'user-1',
    status: 'SCHEDULED',
    videoLinkId: 'link-1',
    budgetCents: 30000,
    heldCents: 30000,
    spentCents: 0,
    city: 'São Paulo',
    region: null,
    radiusKm: 25,
    language: 'pt',
    ageMin: 25,
    ageMax: 45,
    adCopy: 'Conheça a minha página',
    aiCopyAllowed: false,
    aiAdCopy: null,
    startsAt: new Date('2026-12-26T03:00:00Z'),
    endsAt: new Date('2027-01-10T03:00:00Z'),
    timezone: 'America/Sao_Paulo',
    launchedAt: null,
    lastSyncedAt: null,
    user: { profile: { username: 'ana', displayName: 'Ana', headline: null, bio: null, tasteNotes: null, links: [] } },
    ...overrides,
  };
}

function channelRow(overrides: Row = {}): Row {
  return {
    id: 'ch-meta',
    campaignId: 'camp-1',
    channel: 'INSTAGRAM',
    active: true,
    objective: 'TRAFFIC',
    interests: ['business'],
    utm: true,
    utmCampaign: null,
    ga4Id: null,
    googleAdsId: null,
    metaPixelId: null,
    launchStatus: 'LAUNCHING',
    attempts: 0,
    nextAttemptAt: new Date('2026-12-24T00:00:00Z'),
    lockedAt: null,
    lockedBy: null,
    externalAccountId: null,
    externalBudgetId: null,
    externalCampaignId: null,
    externalAdSetId: null,
    externalCreativeId: null,
    externalAdId: null,
    externalStatus: null,
    launchedAt: null,
    launchError: null,
    spentCents: 0,
    impressions: 0,
    reach: 0,
    clicks: 0,
    lastSyncedAt: null,
    ...overrides,
  };
}

function harness(channels: Row[] = [channelRow()], campaigns: Row[] = [campaignRow()]) {
  const channelRows = channels.map((row) => ({ ...row }));
  const campaignRows = campaigns.map((row) => ({ ...row }));

  const prisma = {
    campaignChannel: {
      findUnique: vi.fn(async ({ where }: { where: Row }) => channelRows.find((row) => row['id'] === where['id']) ?? null),
      findMany: vi.fn(async ({ where }: { where?: Row } = {}) => channelRows.filter((row) => (where ? matches(row, where) : true))),
      update: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
        const row = channelRows.find((item) => item['id'] === where['id']);
        if (row) apply(row, data);
        return row;
      }),
      updateMany: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
        const hit = channelRows.filter((row) => matches(row, where));
        for (const row of hit) apply(row, data);
        return { count: hit.length };
      }),
      count: vi.fn(async ({ where }: { where: Row }) => channelRows.filter((row) => matches(row, where)).length),
    },
    campaign: {
      findUnique: vi.fn(async ({ where }: { where: Row }) => campaignRows.find((row) => row['id'] === where['id']) ?? null),
      findFirst: vi.fn(async ({ where }: { where: Row }) => campaignRows.find((row) => matches(row, where)) ?? null),
      findUniqueOrThrow: vi.fn(async ({ where }: { where: Row }) => {
        const row = campaignRows.find((item) => item['id'] === where['id']);
        if (!row) throw new Error('not found');
        return row;
      }),
      findMany: vi.fn(async ({ where }: { where?: Row } = {}) => campaignRows.filter((row) => (where ? matches(row, where) : true))),
      update: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
        const row = campaignRows.find((item) => item['id'] === where['id']);
        if (row) apply(row, data);
        return row;
      }),
      updateMany: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
        const hit = campaignRows.filter((row) => matches(row, where));
        for (const row of hit) apply(row, data);
        return { count: hit.length };
      }),
    },
    creativeRender: {
      findMany: vi.fn(async () => [{ format: '9:16', metaVideoId: 'video-9' }]),
    },
  };

  const meta = {
    status: vi.fn(() => ({ ready: true, graphVersion: 'v27.0', missing: [] as string[], appSecretProof: true })),
    assertAccountUsable: vi.fn(async () => ({ id: 'act_12345678', usable: true })),
    videoStatus: vi.fn(async () => ({ id: 'video-9', ready: true, failed: false, phase: 'ready', errors: [] as string[] })),
    createCampaign: vi.fn(async () => ({ id: 'meta-campaign' })),
    createAdSet: vi.fn(async () => ({ id: 'meta-adset' })),
    createVideoCreative: vi.fn(async () => ({ id: 'meta-creative' })),
    createAd: vi.fn(async () => ({ id: 'meta-ad' })),
    resume: vi.fn(async () => ({ success: true })),
    pause: vi.fn(async () => ({ success: true })),
    entityStatus: vi.fn(async () => ({ id: 'meta-ad', status: 'ACTIVE', effectiveStatus: 'ACTIVE' })),
  };

  const ads = {
    status: vi.fn(() => ({ apiVersion: 'v26', credentialsConfigured: true, operationalAccountConfigured: true, loginCustomerId: null })),
    account: vi.fn(async () => ({ customerId: '1234567890', status: 'ENABLED' })),
    createCampaign: vi.fn(async () => ({
      customerId: '1234567890',
      campaignId: '777',
      campaignResourceName: 'customers/1234567890/campaigns/777',
      budgetResourceName: 'customers/1234567890/campaignBudgets/99',
      status: 'PAUSED',
    })),
    resumeCampaign: vi.fn(async () => ({ campaignId: '777', status: 'ENABLED' })),
    pauseCampaign: vi.fn(async () => ({ campaignId: '777', status: 'PAUSED' })),
  };

  const targeting = {
    resolveGeo: vi.fn(async () => ({ cityKeys: ['2420379'], regionKeys: [], countries: ['BR'], radiusKm: 25, resolved: true })),
    resolveInterests: vi.fn(async () => ['6003107902433']),
  };

  const notifications = { push: vi.fn(async () => undefined) };
  const credits = { release: vi.fn(async () => undefined), spend: vi.fn(async () => undefined), balance: vi.fn() };
  const copy = {
    ensure: vi.fn(async (campaign: CopyBriefing) => adCopyOf(campaign as unknown as CampaignBriefing, campaign.aiAdCopy)),
  };

  const service = new CampaignLauncherService(
    prisma as unknown as PrismaService,
    notifications as unknown as NotificationsService,
    credits as unknown as CreditsService,
    meta as unknown as MetaService,
    ads as unknown as AdsService,
    targeting as unknown as MetaTargetingResolver,
    copy as unknown as CampaignCopyService,
    { publicUrl: 'https://loopgate.test' } as AppEnv,
  );

  return { service, prisma, meta, ads, targeting, notifications, credits, copy, channelRows, campaignRows };
}

describe('launchRetryable', () => {
  it('never retries a precondition the briefing cannot satisfy', () => {
    expect(launchRetryable(new LaunchPreconditionError('sem video'))).toBe(false);
    expect(launchRetryable(new MetaNotConfiguredException(['META_SYSTEM_USER_TOKEN']))).toBe(false);
    expect(launchRetryable(new ForbiddenException('conta bloqueada'))).toBe(false);
  });

  it('retries rate limit and server errors', () => {
    expect(launchRetryable(new HttpException('rate', HttpStatus.TOO_MANY_REQUESTS))).toBe(true);
    expect(launchRetryable(new HttpException('boom', HttpStatus.BAD_GATEWAY))).toBe(true);
    expect(launchRetryable(new Error('socket hang up'))).toBe(true);
  });

  it('never retries a rejected payload', () => {
    expect(launchRetryable(new BadRequestException('targeting invalido'))).toBe(false);
  });

  it('trusts the retryable flag the Google Ads client attaches', () => {
    const payload = { message: 'quota', googleAds: { retryable: true } };
    expect(launchRetryable(new BadRequestException(payload))).toBe(true);
    const fatal = { message: 'CUSTOMER_NOT_ENABLED', googleAds: { retryable: false } };
    expect(launchRetryable(new HttpException(fatal, HttpStatus.SERVICE_UNAVAILABLE))).toBe(false);
  });

  it('grows the backoff exponentially', () => {
    expect(launchRetryDelayMs(1)).toBe(60_000);
    expect(launchRetryDelayMs(2)).toBe(120_000);
    expect(launchRetryDelayMs(4)).toBe(480_000);
  });
});

describe('CampaignLauncherService queue', () => {
  it('queues the active channels and skips the ones the advertiser turned off', async () => {
    const { service, channelRows } = harness([
      channelRow({ id: 'ch-meta', launchStatus: 'PENDING' }),
      channelRow({ id: 'ch-off', channel: 'FACEBOOK', active: false, launchStatus: 'PENDING' }),
    ]);

    const queued = await service.enqueueForCampaign('camp-1');

    expect(queued).toBe(1);
    expect(channelRows[0]['launchStatus']).toBe('QUEUED');
    expect(channelRows[1]['launchStatus']).toBe('SKIPPED');
  });

  it('requeues a channel that had already failed, clearing the old error', async () => {
    const { service, channelRows } = harness([channelRow({ launchStatus: 'FAILED', attempts: 8, launchError: 'conta bloqueada' })]);

    await service.enqueueForCampaign('camp-1');

    expect(channelRows[0]).toMatchObject({ launchStatus: 'QUEUED', attempts: 0, launchError: null });
  });

  it('leases one channel at a time so two sweeps never launch the same thing', async () => {
    const { service, prisma, channelRows } = harness([channelRow({ launchStatus: 'QUEUED' })]);
    const launch = vi.spyOn(service, 'launchChannel').mockResolvedValue({
      channelId: 'ch-meta',
      channel: 'INSTAGRAM',
      launched: true,
      retryable: false,
    });

    const first = await service.sweepLaunchQueue();
    const second = await service.sweepLaunchQueue();

    expect(first.claimed).toBe(1);
    expect(second.claimed).toBe(0);
    expect(launch).toHaveBeenCalledTimes(1);
    expect(channelRows[0]['launchStatus']).toBe('LAUNCHING');
    expect(prisma.campaignChannel.updateMany).toHaveBeenCalled();
  });

  it('takes the channels out of the queue when the campaign is withdrawn', async () => {
    const { service, channelRows } = harness([
      channelRow({ id: 'ch-queued', launchStatus: 'QUEUED', attempts: 3 }),
      channelRow({ id: 'ch-live', channel: 'FACEBOOK', launchStatus: 'LIVE' }),
    ]);

    const removed = await service.dequeueForCampaign('camp-1');

    expect(removed).toBe(1);
    expect(channelRows[0]).toMatchObject({ launchStatus: 'PENDING', attempts: 0 });
    expect(channelRows[1]['launchStatus']).toBe('LIVE');
  });

  it('puts a stale lease back in the queue', async () => {
    const { service, channelRows } = harness([
      channelRow({ launchStatus: 'LAUNCHING', lockedAt: new Date('2026-12-23T00:00:00Z') }),
    ]);

    const requeued = await service.reap(new Date('2026-12-24T00:00:00Z'));

    expect(requeued).toBe(1);
    expect(channelRows[0]).toMatchObject({ launchStatus: 'QUEUED', lockedAt: null });
  });
});

describe('CampaignLauncherService Meta chain', () => {
  it('creates campaign, ad set, creative and ad in order and activates parent first', async () => {
    const { service, meta, channelRows, campaignRows, notifications } = harness();

    const outcome = await service.launchChannel('ch-meta');

    expect(outcome.launched).toBe(true);
    expect(meta.createCampaign).toHaveBeenCalledTimes(1);
    expect(callsOf(meta.createAdSet)[0]?.[0]).toMatchObject({ campaignId: 'meta-campaign', status: 'PAUSED' });
    expect(callsOf(meta.createVideoCreative)[0]?.[0]).toMatchObject({ videoId: 'video-9' });
    expect(callsOf(meta.createAd)[0]?.[0]).toMatchObject({ adSetId: 'meta-adset', creativeId: 'meta-creative', status: 'PAUSED' });
    expect(callsOf(meta.resume).map((call) => call[0])).toEqual(['meta-campaign', 'meta-adset', 'meta-ad']);
    expect(channelRows[0]).toMatchObject({
      launchStatus: 'LIVE',
      externalCampaignId: 'meta-campaign',
      externalAdSetId: 'meta-adset',
      externalCreativeId: 'meta-creative',
      externalAdId: 'meta-ad',
      externalStatus: 'ACTIVE',
      externalAccountId: 'act_12345678',
      launchError: null,
    });
    expect(campaignRows[0]['status']).toBe('RUNNING');
    expect(callsOf(notifications.push)[0]?.[0]).toMatchObject({ type: 'CAMPAIGN_LIVE' });
  });

  it('splits the budget between the active channels after the media share', async () => {
    const { service, meta } = harness([
      channelRow({ id: 'ch-meta' }),
      channelRow({ id: 'ch-google', channel: 'GOOGLE_ADS', launchStatus: 'QUEUED' }),
    ]);

    await service.launchChannel('ch-meta');

    expect(callsOf(meta.createAdSet)[0]?.[0]).toMatchObject({ lifetimeBudgetCents: 7500 });
  });

  it('keeps what it already created when the ad set fails in the middle of the chain', async () => {
    const { service, meta, channelRows, credits } = harness();
    meta.createAdSet.mockRejectedValueOnce(new HttpException('Meta fora do ar', HttpStatus.BAD_GATEWAY));

    const outcome = await service.launchChannel('ch-meta');

    expect(outcome.launched).toBe(false);
    expect(outcome.retryable).toBe(true);
    expect(channelRows[0]).toMatchObject({
      launchStatus: 'QUEUED',
      externalCampaignId: 'meta-campaign',
      externalAdSetId: null,
    });
    expect(String(channelRows[0]['launchError'])).toContain('conjunto de anúncios');
    expect(credits.release).not.toHaveBeenCalled();
  });

  it('resumes the chain on the retry without creating a second campaign', async () => {
    const { service, meta, channelRows } = harness([
      channelRow({ externalCampaignId: 'meta-campaign', attempts: 1, launchError: 'conjunto de anúncios: Meta fora do ar' }),
    ]);

    const outcome = await service.launchChannel('ch-meta');

    expect(outcome.launched).toBe(true);
    expect(meta.createCampaign).not.toHaveBeenCalled();
    expect(meta.createAdSet).toHaveBeenCalledTimes(1);
    expect(channelRows[0]['launchStatus']).toBe('LIVE');
  });

  it('backs off on a rate limit instead of giving up', async () => {
    const { service, meta, channelRows, notifications } = harness();
    meta.createCampaign.mockRejectedValueOnce(
      new HttpException({ message: 'A Meta aplicou limite de requisições nessa conta' }, HttpStatus.TOO_MANY_REQUESTS),
    );

    const outcome = await service.launchChannel('ch-meta');

    expect(outcome.retryable).toBe(true);
    expect(channelRows[0]['launchStatus']).toBe('QUEUED');
    expect(new Date(channelRows[0]['nextAttemptAt'] as Date).getTime()).toBeGreaterThan(Date.now());
    expect(notifications.push).not.toHaveBeenCalled();
  });

  it('gives up and warns the advertiser when the attempts run out, keeping the credit held', async () => {
    const { service, meta, channelRows, campaignRows, notifications, credits } = harness([
      channelRow({ attempts: MAX_LAUNCH_ATTEMPTS - 1 }),
    ]);
    meta.createCampaign.mockRejectedValueOnce(new HttpException('Meta fora do ar', HttpStatus.BAD_GATEWAY));

    const outcome = await service.launchChannel('ch-meta');

    expect(outcome.launched).toBe(false);
    expect(channelRows[0]['launchStatus']).toBe('FAILED');
    expect(campaignRows[0]).toMatchObject({ status: 'SCHEDULED', heldCents: 30000 });
    expect(credits.release).not.toHaveBeenCalled();
    expect(callsOf(notifications.push)[0]?.[0]).toMatchObject({ type: 'CAMPAIGN_LAUNCH_FAILED' });
  });
});

describe('CampaignLauncherService preconditions', () => {
  it('refuses before the funnel when the Meta integration is not enabled', async () => {
    const { service, meta, channelRows } = harness();
    meta.status.mockReturnValue({ ready: false, graphVersion: 'v27.0', missing: ['META_SYSTEM_USER_TOKEN'], appSecretProof: false });

    const outcome = await service.launchChannel('ch-meta');

    expect(outcome.retryable).toBe(false);
    expect(channelRows[0]['launchStatus']).toBe('FAILED');
    expect(String(channelRows[0]['launchError'])).toContain('META_SYSTEM_USER_TOKEN');
    expect(meta.createCampaign).not.toHaveBeenCalled();
  });

  it('refuses before the funnel when the Meta ad account has no payment method', async () => {
    const { service, meta, channelRows } = harness();
    meta.assertAccountUsable.mockRejectedValueOnce(new ForbiddenException('A conta de anúncios não tem forma de pagamento cadastrada'));

    const outcome = await service.launchChannel('ch-meta');

    expect(outcome.retryable).toBe(false);
    expect(channelRows[0]['launchStatus']).toBe('FAILED');
    expect(meta.createCampaign).not.toHaveBeenCalled();
  });

  it('refuses before the funnel when the Google Ads account is not enabled', async () => {
    const { service, ads, channelRows } = harness([channelRow({ id: 'ch-google', channel: 'GOOGLE_ADS' })]);
    const notEnabled = new HttpException(
      { message: 'CUSTOMER_NOT_ENABLED', googleAds: { retryable: false, hint: 'conclua o faturamento' } },
      HttpStatus.FORBIDDEN,
    );
    ads.account.mockRejectedValueOnce(notEnabled);

    const outcome = await service.launchChannel('ch-google');

    expect(outcome.retryable).toBe(false);
    expect(channelRows[0]['launchStatus']).toBe('FAILED');
    expect(ads.createCampaign).not.toHaveBeenCalled();
  });

  it('refuses when the Google Ads credentials are missing', async () => {
    const { service, ads, channelRows } = harness([channelRow({ id: 'ch-google', channel: 'GOOGLE_ADS' })]);
    ads.status.mockReturnValue({ apiVersion: 'v26', credentialsConfigured: false, operationalAccountConfigured: false, loginCustomerId: null });

    const outcome = await service.launchChannel('ch-google');

    expect(outcome.retryable).toBe(false);
    expect(String(channelRows[0]['launchError'])).toContain('GOOGLE_ADS_OAUTH_CLIENT_ID');
    expect(ads.account).not.toHaveBeenCalled();
  });

  it('refuses when the operating Google Ads account is not configured', async () => {
    const { service, ads, channelRows } = harness([channelRow({ id: 'ch-google', channel: 'GOOGLE_ADS' })]);
    ads.status.mockReturnValue({ apiVersion: 'v26', credentialsConfigured: true, operationalAccountConfigured: false, loginCustomerId: null });

    await service.launchChannel('ch-google');

    expect(String(channelRows[0]['launchError'])).toContain('GOOGLE_ADS_CUSTOMER_ID');
  });

  it('refuses the YouTube channel without calling the API', async () => {
    const { service, ads, channelRows } = harness([channelRow({ id: 'ch-youtube', channel: 'YOUTUBE' })]);

    const outcome = await service.launchChannel('ch-youtube');

    expect(outcome.retryable).toBe(false);
    expect(String(channelRows[0]['launchError'])).toContain(YOUTUBE_UNSUPPORTED.slice(0, 40));
    expect(ads.createCampaign).not.toHaveBeenCalled();
  });

  it('waits for the creative instead of failing when the video has not reached the Meta yet', async () => {
    const { service, prisma, channelRows } = harness();
    prisma.creativeRender.findMany.mockResolvedValueOnce([]);

    const outcome = await service.launchChannel('ch-meta');

    expect(outcome.retryable).toBe(true);
    expect(channelRows[0]['launchStatus']).toBe('QUEUED');
    expect(String(channelRows[0]['launchError'])).toContain('criativo');
  });

  it('waits while the Meta is still processing the video', async () => {
    const { service, meta, channelRows } = harness();
    meta.videoStatus.mockResolvedValueOnce({ id: 'video-9', ready: false, failed: false, phase: 'processing', errors: [] });

    const outcome = await service.launchChannel('ch-meta');

    expect(outcome.retryable).toBe(true);
    expect(channelRows[0]['launchStatus']).toBe('QUEUED');
  });

  it('gives up when the Meta rejected the video', async () => {
    const { service, meta, channelRows } = harness();
    meta.videoStatus.mockResolvedValueOnce({ id: 'video-9', ready: false, failed: true, phase: 'error', errors: ['formato invalido'] });

    const outcome = await service.launchChannel('ch-meta');

    expect(outcome.retryable).toBe(false);
    expect(channelRows[0]['launchStatus']).toBe('FAILED');
  });

  it('refuses when the campaign has no video link at all', async () => {
    const { service, channelRows } = harness([channelRow()], [campaignRow({ videoLinkId: null })]);

    const outcome = await service.launchChannel('ch-meta');

    expect(outcome.retryable).toBe(false);
    expect(String(channelRows[0]['launchError'])).toContain('link de vídeo');
  });

  it('refuses when the advertiser has no published profile to send traffic to', async () => {
    const { service, channelRows } = harness([channelRow()], [campaignRow({ user: { profile: null } })]);

    const outcome = await service.launchChannel('ch-meta');

    expect(outcome.retryable).toBe(false);
    expect(String(channelRows[0]['launchError'])).toContain('perfil publicado');
  });

  it('refuses when there is no ad copy and no AI authorisation', async () => {
    const { service, channelRows } = harness([channelRow()], [campaignRow({ adCopy: null, aiCopyAllowed: false })]);

    const outcome = await service.launchChannel('ch-meta');

    expect(outcome.retryable).toBe(false);
    expect(String(channelRows[0]['launchError'])).toContain('texto de anúncio');
  });

  it('refuses when the period is missing', async () => {
    const { service, channelRows } = harness([channelRow()], [campaignRow({ startsAt: null, endsAt: null })]);

    const outcome = await service.launchChannel('ch-meta');

    expect(outcome.retryable).toBe(false);
    expect(String(channelRows[0]['launchError'])).toContain('período');
  });
});

describe('CampaignLauncherService Google chain', () => {
  it('creates the campaign with micros and dates and activates it', async () => {
    const { service, ads, channelRows, campaignRows } = harness([channelRow({ id: 'ch-google', channel: 'GOOGLE_ADS' })]);

    const outcome = await service.launchChannel('ch-google');

    expect(outcome.launched).toBe(true);
    expect(callsOf(ads.createCampaign)[0]?.[0]).toMatchObject({
      startDate: '2026-12-26',
      endDate: '2027-01-10',
      startPaused: true,
      advertisingChannelType: 'SEARCH',
    });
    expect(ads.resumeCampaign).toHaveBeenCalledWith('777', '1234567890');
    expect(channelRows[0]).toMatchObject({
      launchStatus: 'LIVE',
      externalCampaignId: '777',
      externalAccountId: '1234567890',
      externalBudgetId: 'customers/1234567890/campaignBudgets/99',
      externalStatus: 'ENABLED',
    });
    expect(campaignRows[0]['status']).toBe('RUNNING');
  });

  it('does not create a second campaign when only the activation failed', async () => {
    const { service, ads, channelRows } = harness([
      channelRow({ id: 'ch-google', channel: 'GOOGLE_ADS', externalCampaignId: '777', externalAccountId: '1234567890' }),
    ]);

    await service.launchChannel('ch-google');

    expect(ads.createCampaign).not.toHaveBeenCalled();
    expect(channelRows[0]['launchStatus']).toBe('LIVE');
  });
});

describe('CampaignLauncherService lifecycle', () => {
  it('promotes SCHEDULED to RUNNING only once even with two channels landing together', async () => {
    const { service, campaignRows, notifications } = harness([
      channelRow({ id: 'ch-meta' }),
      channelRow({ id: 'ch-face', channel: 'FACEBOOK' }),
    ]);

    await service.launchChannel('ch-meta');
    await service.launchChannel('ch-face');

    expect(campaignRows[0]['status']).toBe('RUNNING');
    const live = callsOf(notifications.push).filter((call) => call[0]?.['type'] === 'CAMPAIGN_LIVE');
    expect(live).toHaveLength(1);
  });

  it('pauses the campaign and the external objects', async () => {
    const { service, meta, channelRows, campaignRows, notifications } = harness(
      [channelRow({ launchStatus: 'LIVE', externalCampaignId: 'meta-campaign' })],
      [campaignRow({ status: 'RUNNING' })],
    );

    const paused = await service.pause('camp-1', 'advertiser', 'user-1');

    expect(paused).toBe(true);
    expect(meta.pause).toHaveBeenCalledWith('meta-campaign');
    expect(campaignRows[0]['status']).toBe('PAUSED');
    expect(channelRows[0]['launchStatus']).toBe('PAUSED');
    expect(callsOf(notifications.push)[0]?.[0]).toMatchObject({ type: 'CAMPAIGN_PAUSED' });
  });

  it('refuses a second pause of the same campaign', async () => {
    const { service, meta } = harness(
      [channelRow({ launchStatus: 'LIVE', externalCampaignId: 'meta-campaign' })],
      [campaignRow({ status: 'RUNNING' })],
    );

    expect(await service.pause('camp-1', 'advertiser', 'user-1')).toBe(true);
    meta.pause.mockClear();
    expect(await service.pause('camp-1', 'advertiser', 'user-1')).toBe(false);
    expect(meta.pause).not.toHaveBeenCalled();
  });

  it('resumes a paused campaign while there is credit held', async () => {
    const { service, meta, campaignRows, channelRows } = harness(
      [channelRow({ launchStatus: 'PAUSED', externalCampaignId: 'meta-campaign' })],
      [campaignRow({ status: 'PAUSED' })],
    );

    const resumed = await service.resume('camp-1', 'user-1');

    expect(resumed).toBe(true);
    expect(meta.resume).toHaveBeenCalledWith('meta-campaign');
    expect(campaignRows[0]['status']).toBe('RUNNING');
    expect(channelRows[0]['launchStatus']).toBe('LIVE');
  });

  it('refuses to resume a campaign with no credit held', async () => {
    const { service } = harness([channelRow()], [campaignRow({ status: 'PAUSED', heldCents: 0 })]);

    await expect(service.resume('camp-1', 'user-1')).rejects.toThrow(BadRequestException);
  });

  it('refuses to touch a campaign that belongs to someone else', async () => {
    const { service } = harness([channelRow()], [campaignRow({ status: 'RUNNING' })]);

    await expect(service.pause('camp-1', 'advertiser', 'other-user')).rejects.toThrow('Campanha não encontrada.');
  });

  it('finishes the campaign at the end of the period and gives the leftover back', async () => {
    const { service, meta, credits, campaignRows, channelRows, notifications } = harness(
      [channelRow({ launchStatus: 'LIVE', externalCampaignId: 'meta-campaign' })],
      [campaignRow({ status: 'RUNNING', heldCents: 4200, spentCents: 25800, endsAt: new Date('2026-12-20T00:00:00Z') })],
    );

    const finished = await service.sweepLifecycle(new Date('2026-12-24T00:00:00Z'));

    expect(finished).toBe(1);
    expect(campaignRows[0]['status']).toBe('FINISHED');
    expect(channelRows[0]['launchStatus']).toBe('PAUSED');
    expect(meta.pause).toHaveBeenCalledWith('meta-campaign');
    expect(credits.release).toHaveBeenCalledWith('user-1', 4200, { campaignId: 'camp-1', note: 'campaign finished (period)' });
    expect(callsOf(notifications.push)[0]?.[0]).toMatchObject({ type: 'CAMPAIGN_FINISHED', bodyKey: 'notify.campaignFinished.period' });
  });

  it('never finishes the same campaign twice', async () => {
    const { service, credits } = harness(
      [channelRow({ launchStatus: 'LIVE', externalCampaignId: 'meta-campaign' })],
      [campaignRow({ status: 'RUNNING', heldCents: 1000, endsAt: new Date('2026-12-20T00:00:00Z') })],
    );

    expect(await service.finish('camp-1', 'period')).toBe(true);
    expect(await service.finish('camp-1', 'period')).toBe(false);
    expect(credits.release).toHaveBeenCalledTimes(1);
  });

  it('leaves a campaign that is still in review out of the launch queue', async () => {
    const { service, prisma } = harness([channelRow({ launchStatus: 'QUEUED' })], [campaignRow({ status: 'REVIEW' })]);

    await service.sweepLaunchQueue();

    expect(callsOf(prisma.campaignChannel.findMany)[0]?.[0]).toMatchObject({
      where: { campaign: { status: { in: ['SCHEDULED', 'RUNNING'] } } },
    });
  });
});
