import { describe, expect, it } from 'vitest';
import {
  CHANNEL_PLATFORM,
  LaunchPreconditionError,
  META_LOCALES,
  YOUTUBE_UNSUPPORTED,
  adCopyOf,
  budgetShares,
  campaignLabel,
  mediaBudgetCents,
  planGoogle,
  planMeta,
  taggedUrl,
  trackingTags,
  type CampaignBriefing,
  type ChannelBriefing,
  type LaunchContext,
} from './launch.plan.js';

function briefing(overrides: Partial<CampaignBriefing> = {}): CampaignBriefing {
  return {
    id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    budgetCents: 30000,
    city: 'São Paulo',
    region: null,
    radiusKm: 25,
    language: 'pt',
    ageMin: 25,
    ageMax: 45,
    adCopy: 'Conheça a minha página',
    aiCopyAllowed: false,
    startsAt: new Date('2026-12-26T03:00:00Z'),
    endsAt: new Date('2027-01-10T03:00:00Z'),
    timezone: 'America/Sao_Paulo',
    ...overrides,
  };
}

function channel(overrides: Partial<ChannelBriefing> = {}): ChannelBriefing {
  return {
    channel: 'INSTAGRAM',
    objective: 'TRAFFIC',
    interests: ['business'],
    utm: true,
    utmCampaign: null,
    ga4Id: null,
    googleAdsId: null,
    metaPixelId: null,
    ...overrides,
  };
}

function context(overrides: Partial<LaunchContext> = {}): LaunchContext {
  return {
    campaign: briefing(),
    channel: channel(),
    destinationUrl: 'https://loopgate.test/ana',
    budgetCents: 15000,
    geo: { cityKeys: ['2420379'], regionKeys: [], countries: ['BR'], radiusKm: 25, resolved: true },
    metaVideoId: 'video-9',
    interestIds: ['6003107902433'],
    ...overrides,
  };
}

describe('channel routing', () => {
  it('sends each channel to its platform', () => {
    expect(CHANNEL_PLATFORM.INSTAGRAM).toBe('meta');
    expect(CHANNEL_PLATFORM.FACEBOOK).toBe('meta');
    expect(CHANNEL_PLATFORM.GOOGLE_ADS).toBe('google');
    expect(CHANNEL_PLATFORM.YOUTUBE).toBe('google');
  });

  it('keeps a locale id for every language the briefing accepts', () => {
    for (const language of ['pt', 'en', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'he']) {
      expect(META_LOCALES[language]).toBeGreaterThan(0);
    }
  });
});

describe('tracking tags', () => {
  it('builds the utm set with the campaign id as content', () => {
    const tags = new URLSearchParams(trackingTags(briefing(), channel()));
    expect(tags.get('utm_source')).toBe('instagram');
    expect(tags.get('utm_medium')).toBe('cpc');
    expect(tags.get('utm_campaign')).toBe('loopgate-aaaaaaaa');
    expect(tags.get('utm_content')).toBe('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');
  });

  it('honours the advertiser campaign name and the ga4 id', () => {
    const tags = new URLSearchParams(trackingTags(briefing(), channel({ utmCampaign: 'verao', ga4Id: 'G-ABC123' })));
    expect(tags.get('utm_campaign')).toBe('verao');
    expect(tags.get('ga4_id')).toBe('G-ABC123');
  });

  it('writes nothing when the advertiser turned utm off', () => {
    expect(trackingTags(briefing(), channel({ utm: false }))).toBe('');
    expect(taggedUrl('https://loopgate.test/ana', '')).toBe('https://loopgate.test/ana');
  });

  it('appends the tags respecting an existing query string', () => {
    expect(taggedUrl('https://loopgate.test/ana?x=1', 'utm_medium=cpc')).toBe('https://loopgate.test/ana?x=1&utm_medium=cpc');
    expect(taggedUrl('https://loopgate.test/ana', 'utm_medium=cpc')).toBe('https://loopgate.test/ana?utm_medium=cpc');
  });
});

describe('ad copy', () => {
  it('uses what the advertiser wrote', () => {
    expect(adCopyOf(briefing())).toBe('Conheça a minha página');
  });

  it('falls back to the language copy when the advertiser allowed the AI', () => {
    expect(adCopyOf(briefing({ adCopy: null, aiCopyAllowed: true }))).toContain('um link');
    expect(adCopyOf(briefing({ adCopy: '   ', aiCopyAllowed: true, language: 'en' }))).toContain('single link');
  });

  it('refuses to invent copy the advertiser did not authorise', () => {
    expect(() => adCopyOf(briefing({ adCopy: null, aiCopyAllowed: false }))).toThrow(LaunchPreconditionError);
  });
});

describe('planMeta', () => {
  it('builds the whole chain from the briefing', () => {
    const plan = planMeta(context());

    expect(plan.campaign).toMatchObject({
      objective: 'OUTCOME_TRAFFIC',
      status: 'PAUSED',
      specialAdCategories: [],
      startTime: '2026-12-26T00:00:00-03:00',
      stopTime: '2027-01-10T23:59:59-03:00',
    });
    expect(plan.campaign.dailyBudgetCents).toBeUndefined();
    expect(plan.campaign.lifetimeBudgetCents).toBeUndefined();
    expect(plan.adSet).toMatchObject({
      optimizationGoal: 'LINK_CLICKS',
      billingEvent: 'IMPRESSIONS',
      lifetimeBudgetCents: 15000,
      endTime: '2027-01-10T23:59:59-03:00',
      status: 'PAUSED',
    });
    expect(plan.ad.status).toBe('PAUSED');
    expect(plan.videoId).toBe('video-9');
  });

  it('never puts the budget on the campaign and on the ad set at once', () => {
    const plan = planMeta(context());
    const onCampaign = Boolean(plan.campaign.dailyBudgetCents ?? plan.campaign.lifetimeBudgetCents);
    const onAdSet = Boolean(plan.adSet.dailyBudgetCents ?? plan.adSet.lifetimeBudgetCents);
    expect(onCampaign && onAdSet).toBe(false);
    expect(onAdSet).toBe(true);
  });

  it('maps city plus radius, age, language, interests and placement into targeting', () => {
    const plan = planMeta(context());
    expect(plan.adSet.targeting).toMatchObject({
      cityTargets: [{ key: '2420379', radiusKm: 25 }],
      ageMin: 25,
      ageMax: 45,
      localeIds: [32],
      interestIds: ['6003107902433'],
      publisherPlatforms: ['instagram'],
    });
    expect(plan.adSet.targeting?.countries).toBeUndefined();
  });

  it('falls back to country targeting when the geo lookup found nothing', () => {
    const plan = planMeta(context({ geo: { cityKeys: [], regionKeys: [], countries: ['BR'], radiusKm: 25, resolved: false } }));
    expect(plan.adSet.targeting).toMatchObject({ countries: ['BR'] });
    expect(plan.adSet.targeting?.cityTargets).toBeUndefined();
  });

  it('targets the region when the briefing has no city', () => {
    const plan = planMeta(
      context({
        campaign: briefing({ city: null, region: 'Sudeste', radiusKm: null }),
        geo: { cityKeys: [], regionKeys: ['456'], countries: ['BR'], radiusKm: null, resolved: true },
      }),
    );
    expect(plan.adSet.targeting).toMatchObject({ regionKeys: ['456'] });
  });

  it('carries the tracking tags to the creative and the pixel to the ad', () => {
    const plan = planMeta(context({ channel: channel({ metaPixelId: '1234567890123' }) }));
    expect(plan.creative.urlTags).toContain('utm_medium=cpc');
    expect(plan.creative.link).toContain('utm_medium=cpc');
    expect(plan.ad.trackingPixelId).toBe('1234567890123');
  });

  it('switches the goal for reach and for views', () => {
    expect(planMeta(context({ channel: channel({ objective: 'REACH' }) })).adSet).toMatchObject({
      objective: 'OUTCOME_AWARENESS',
      optimizationGoal: 'REACH',
    });
    expect(planMeta(context({ channel: channel({ objective: 'VIEWS' }) })).adSet).toMatchObject({
      objective: 'OUTCOME_AWARENESS',
      optimizationGoal: 'THRUPLAY',
    });
  });

  it('refuses without a ready video id', () => {
    expect(() => planMeta(context({ metaVideoId: null }))).toThrow(/video_id/);
    expect(() => planMeta(context({ metaVideoId: '  ' }))).toThrow(LaunchPreconditionError);
  });

  it('refuses without a period', () => {
    expect(() => planMeta(context({ campaign: briefing({ startsAt: null }) }))).toThrow(/período/);
  });

  it('refuses a channel with no budget left after the split', () => {
    expect(() => planMeta(context({ budgetCents: 0 }))).toThrow(/orçamento/);
  });

  it('refuses a channel that is not served by the Meta', () => {
    expect(() => planMeta(context({ channel: channel({ channel: 'GOOGLE_ADS' }) }))).toThrow(/não é veiculado pela Meta/);
  });
});

describe('planGoogle', () => {
  it('turns the total budget into a daily budget with dates in the campaign timezone', () => {
    const plan = planGoogle(context({ channel: channel({ channel: 'GOOGLE_ADS' }), budgetCents: 16000 }));
    expect(plan).toMatchObject({
      advertisingChannelType: 'SEARCH',
      biddingStrategy: 'MAXIMIZE_CLICKS',
      startDate: '2026-12-26',
      endDate: '2027-01-10',
      startPaused: true,
      dailyBudgetCents: 1000,
    });
  });

  it('never goes below the Google Ads daily budget floor', () => {
    const plan = planGoogle(context({ channel: channel({ channel: 'GOOGLE_ADS' }), budgetCents: 200 }));
    expect(plan.dailyBudgetCents).toBe(100);
  });

  it('uses manual cpc outside the traffic objective', () => {
    const plan = planGoogle(context({ channel: channel({ channel: 'GOOGLE_ADS', objective: 'REACH' }) }));
    expect(plan.biddingStrategy).toBe('MANUAL_CPC');
  });

  it('refuses the YouTube channel early with a legible reason', () => {
    expect(() => planGoogle(context({ channel: channel({ channel: 'YOUTUBE' }) }))).toThrow(YOUTUBE_UNSUPPORTED);
  });

  it('refuses a channel that is not served by the Google Ads', () => {
    expect(() => planGoogle(context({ channel: channel({ channel: 'FACEBOOK' }) }))).toThrow(/não é veiculado pelo Google Ads/);
  });
});

describe('budgetShares', () => {
  it('splits without losing a cent', () => {
    expect(budgetShares(10000, 3)).toEqual([3334, 3333, 3333]);
    expect(budgetShares(10000, 3).reduce((a, b) => a + b, 0)).toBe(10000);
    expect(budgetShares(10000, 1)).toEqual([10000]);
    expect(budgetShares(10000, 0)).toEqual([]);
  });
});

describe('campaignLabel', () => {
  it('keeps the campaign recognisable in the ad manager', () => {
    expect(campaignLabel(briefing(), 'INSTAGRAM')).toBe('LoopGate aaaaaaaa INSTAGRAM');
  });
});

describe('mediaBudgetCents', () => {
  it('investe metade do credito em midia por padrao', () => {
    expect(mediaBudgetCents(2000, 50)).toBe(1000);
    expect(mediaBudgetCents(2700, 50)).toBe(1350);
  });

  it('arredonda para baixo e nunca passa do total', () => {
    expect(mediaBudgetCents(999, 50)).toBe(499);
    expect(mediaBudgetCents(1000, 100)).toBe(1000);
  });

  it('trata valores invalidos sem quebrar', () => {
    expect(mediaBudgetCents(0, 50)).toBe(0);
    expect(mediaBudgetCents(-100, 50)).toBe(0);
    expect(mediaBudgetCents(1000, 0)).toBe(10);
    expect(mediaBudgetCents(1000, 999)).toBe(1000);
  });
});

describe('mediaBudgetCents sem configuracao', () => {
  it('usa metade quando a configuracao vem ausente', () => {
    expect(mediaBudgetCents(2000, undefined)).toBe(1000);
    expect(mediaBudgetCents(2000, Number.NaN)).toBe(1000);
  });
});
