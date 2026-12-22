import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpException } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { MetaGraphClient } from './meta.client.js';
import { MetaService } from './meta.service.js';
import { META_GRAPH_VERSION, loadMetaConfig, metaReadiness } from './meta.config.js';
import { MetaNotConfiguredException } from './meta.errors.js';

const TOKEN = 'EAA-system-user-token';
const SECRET = 'app-secret';

const blank = {
  META_BUSINESS_ID: '1898202194515024',
  META_AD_ACCOUNT_ID: 'act_1195865832836804',
  META_PAGE_ID: '1530698340127263',
  META_PIXEL_ID: '1601100971820290',
} as NodeJS.ProcessEnv;

const live = { ...blank, META_APP_ID: '123456789012345', META_APP_SECRET: SECRET, META_SYSTEM_USER_TOKEN: TOKEN } as NodeJS.ProcessEnv;

function service(raw: NodeJS.ProcessEnv): MetaService {
  return new MetaService(new MetaGraphClient(loadMetaConfig(raw)));
}

function formBody(init: RequestInit): URLSearchParams {
  return new URLSearchParams(init.body as string);
}

function answer(body: unknown, status = 200): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe('meta config', () => {
  it('pins a single Graph API version and builds both hosts from it', () => {
    const config = loadMetaConfig(live);
    expect(config.graphVersion).toBe(META_GRAPH_VERSION);
    expect(config.graphUrl).toBe(`https://graph.facebook.com/${META_GRAPH_VERSION}`);
    expect(config.graphVideoUrl).toBe(`https://graph-video.facebook.com/${META_GRAPH_VERSION}`);
  });

  it('reports what is missing while the App Review is pending', () => {
    const readiness = metaReadiness(loadMetaConfig(blank));
    expect(readiness.ready).toBe(false);
    expect(readiness.missing).toEqual(['META_SYSTEM_USER_TOKEN']);
    expect(readiness.blockedBy).toContain('App Review');
  });

  it('rejects malformed identifiers instead of sending them to the Graph API', () => {
    expect(() => loadMetaConfig({ ...live, META_AD_ACCOUNT_ID: '1195865832836804' })).toThrow(/act_/);
  });
});

describe('MetaService without a token', () => {
  it('fails with the App Review message and never calls the Graph API', async () => {
    const fetchMock = answer({});
    const meta = service(blank);
    await expect(meta.createCampaign({ name: 'LoopGate', objective: 'OUTCOME_TRAFFIC' })).rejects.toBeInstanceOf(MetaNotConfiguredException);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(meta.status().ready).toBe(false);
  });
});

describe('MetaService with a token', () => {
  it('signs the call with appsecret_proof and posts the campaign payload', async () => {
    const fetchMock = answer({ id: '120200000000000000' });
    const created = await service(live).createCampaign({ name: 'LoopGate', objective: 'OUTCOME_TRAFFIC', dailyBudgetCents: 3000 });

    expect(created.id).toBe('120200000000000000');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`https://graph.facebook.com/${META_GRAPH_VERSION}/act_1195865832836804/campaigns`);
    expect((init.headers as Record<string, string>)['Authorization']).toBe(`Bearer ${TOKEN}`);
    const body = formBody(init);
    expect(body.get('appsecret_proof')).toBe(createHmac('sha256', SECRET).update(TOKEN).digest('hex'));
    expect(body.get('special_ad_categories')).toBe('[]');
    expect(body.get('status')).toBe('PAUSED');
    expect(body.get('daily_budget')).toBe('3000');
  });

  it('uses the configured Page and Instagram identity on the creative', async () => {
    const fetchMock = answer({ id: '23850000000000000' });
    await service({ ...live, META_IG_USER_ID: '17841400000000000' }).createVideoCreative({
      name: 'LoopGate vídeo',
      videoId: '10000000000000000',
      message: 'Tráfego pago sem complicação',
      link: 'https://loopgate.com.br',
    });
    const body = formBody((fetchMock.mock.calls[0] as [string, RequestInit])[1]);
    const spec = JSON.parse(body.get('object_story_spec') ?? '{}') as Record<string, unknown>;
    expect(spec['page_id']).toBe('1530698340127263');
    expect(spec['instagram_user_id']).toBe('17841400000000000');
  });

  it('turns a Graph OAuth error into a 401 carrying code and fbtrace_id', async () => {
    answer(
      { error: { message: 'Invalid OAuth access token.', type: 'OAuthException', code: 190, error_subcode: 463, fbtrace_id: 'Abc123' } },
      400,
    );
    const error = await service(live)
      .createCampaign({ name: 'LoopGate', objective: 'OUTCOME_TRAFFIC' })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(401);
    expect((error as HttpException).message).toContain('code 190');
    expect((error as HttpException).message).toContain('Abc123');
  });

  it('turns a permission error into a 403 that points at the System User', async () => {
    answer({ error: { message: 'Ad account owner has NOT grant ads_management permission', code: 272, fbtrace_id: 'Zzz' } }, 403);
    const error = await service(live)
      .createAd({ name: 'ad', adSetId: '23850000000000000', creativeId: '23850000000000001' })
      .catch((caught: unknown) => caught);
    expect((error as HttpException).getStatus()).toBe(403);
    expect((error as HttpException).message).toContain('ads_management');
  });

  it('normalizes insights into integers, cents and totals', async () => {
    answer({
      data: [
        { impressions: '1200', reach: '900', clicks: '48', unique_clicks: '40', spend: '12.34', cpc: '0.26', cpm: '10.28', ctr: '4', frequency: '1.33', account_currency: 'BRL', date_start: '2026-12-01', date_stop: '2026-12-07' },
        { impressions: '800', reach: '600', clicks: '32', unique_clicks: '28', spend: '7.66', cpc: '0.24', cpm: '9.58', ctr: '4', frequency: '1.33', account_currency: 'BRL', date_start: '2026-12-08', date_stop: '2026-12-14' },
      ],
    });
    const report = await service(live).campaignInsights('120200000000000000', { since: '2026-12-01', until: '2026-12-14' });
    expect(report.rows).toHaveLength(2);
    expect(report.rows[0]?.spendCents).toBe(1234);
    expect(report.totals.impressions).toBe(2000);
    expect(report.totals.reach).toBe(1500);
    expect(report.totals.spendCents).toBe(2000);
    expect(report.totals.cpcCents).toBe(25);
    expect(report.totals.currency).toBe('BRL');
  });

  it('refuses a half filled period before calling the Graph API', async () => {
    const fetchMock = answer({ data: [] });
    await expect(service(live).campaignInsights('120200000000000000', { since: '2026-12-01' })).rejects.toThrow(/since e until/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
