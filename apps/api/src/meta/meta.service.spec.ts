import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpException } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { MetaGraphClient } from './meta.client.js';
import { MetaService } from './meta.service.js';
import { META_GRAPH_VERSION, loadMetaConfig, metaReadiness } from './meta.config.js';
import { MetaNotConfiguredException, parseRateLimitUsage, redactSecrets } from './meta.errors.js';
import type { GraphError } from './meta.errors.js';

const TOKEN = 'EAAsystemusertoken0123456789';
const SECRET = 'app-secret';
const PROOF = createHmac('sha256', SECRET).update(TOKEN).digest('hex');
const ACCOUNT = 'act_1195865832836804';
const PAGE = '1530698340127263';
const PIXEL = '1601100971820290';
const BUSINESS = '1898202194515024';
const CAMPAIGN = '120200000000000000';
const ADSET = '23850000000000000';
const CREATIVE = '23850000000000001';
const VIDEO = '10000000000000000';

const blank = {
  META_BUSINESS_ID: BUSINESS,
  META_AD_ACCOUNT_ID: ACCOUNT,
  META_PAGE_ID: PAGE,
  META_PIXEL_ID: PIXEL,
} as NodeJS.ProcessEnv;

const live = {
  ...blank,
  META_APP_ID: '123456789012345',
  META_APP_SECRET: SECRET,
  META_SYSTEM_USER_TOKEN: TOKEN,
  META_RETRY_BASE_MS: '0',
  META_RETRY_MAX_MS: '50',
} as NodeJS.ProcessEnv;

type FetchMock = ReturnType<typeof vi.fn>;

function service(raw: NodeJS.ProcessEnv): MetaService {
  return new MetaService(new MetaGraphClient(loadMetaConfig(raw)));
}

function client(raw: NodeJS.ProcessEnv = live): MetaGraphClient {
  return new MetaGraphClient(loadMetaConfig(raw));
}

function call(fetchMock: FetchMock, index = 0): [string, RequestInit] {
  return fetchMock.mock.calls[index] as [string, RequestInit];
}

function formBody(init: RequestInit): URLSearchParams {
  return new URLSearchParams(init.body as string);
}

function json(init: RequestInit, key: string): Record<string, unknown> {
  return JSON.parse(formBody(init).get(key) ?? '{}') as Record<string, unknown>;
}

function headerOf(init: RequestInit, key: string): string | undefined {
  return (init.headers as Record<string, string>)[key];
}

interface Reply {
  body: unknown;
  status?: number;
  headers?: Record<string, string>;
  raw?: string;
  reject?: Error;
}

function respond(reply: Reply): Response {
  const headers = { 'Content-Type': 'application/json', ...reply.headers };
  const payload = reply.raw ?? JSON.stringify(reply.body);
  return new Response(payload, { status: reply.status ?? 200, headers });
}

function answer(body: unknown, status = 200, headers: Record<string, string> = {}): FetchMock {
  return queue([{ body, status, headers }]);
}

function queue(replies: Reply[]): FetchMock {
  let index = 0;
  const fetchMock = vi.fn(async () => {
    const reply = replies[Math.min(index, replies.length - 1)] as Reply;
    index += 1;
    if (reply.reject) throw reply.reject;
    return respond(reply);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function graphError(error: GraphError, status = 400, headers: Record<string, string> = {}): FetchMock {
  return answer({ error }, status, headers);
}

function aborted(): Error {
  const error = new Error('The operation was aborted.');
  error.name = 'AbortError';
  return error;
}

async function failure(promise: Promise<unknown>): Promise<HttpException> {
  const caught = await promise.catch((error: unknown) => error);
  expect(caught).toBeInstanceOf(HttpException);
  return caught as HttpException;
}

const INSIGHT_ROW = {
  campaign_id: CAMPAIGN,
  campaign_name: 'LoopGate tráfego',
  impressions: '1200',
  reach: '900',
  clicks: '48',
  unique_clicks: '40',
  spend: '12.34',
  cpc: '0.26',
  cpm: '10.28',
  ctr: '4',
  frequency: '1.33',
  account_currency: 'BRL',
  date_start: '2026-12-01',
  date_stop: '2026-12-07',
  actions: [
    { action_type: 'link_click', value: '48' },
    { action_type: 'offsite_conversion.fb_pixel_purchase', value: '3', '1d_view': '1', '7d_click': '2' },
  ],
  action_values: [{ action_type: 'offsite_conversion.fb_pixel_purchase', value: '249.90' }],
};

const ACTIVE_ACCOUNT = {
  id: ACCOUNT,
  account_id: '1195865832836804',
  account_status: 1,
  disable_reason: 0,
  currency: 'BRL',
  timezone_name: 'America/Sao_Paulo',
  spend_cap: '0',
  amount_spent: '125000',
  balance: '0',
  funding_source_details: { id: '99887766', type: 1, display_string: 'Mastercard *1234' },
  business: { id: BUSINESS, name: 'Sylux' },
};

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

  it('refuses a Graph API version already past the two year deprecation window', () => {
    expect(() => loadMetaConfig({ ...live, META_GRAPH_VERSION: 'v12.0' })).toThrow(/deprecation window/);
    expect(loadMetaConfig({ ...live, META_GRAPH_VERSION: 'v23.0' }).graphVersion).toBe('v23.0');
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

describe('Graph API request protocol', () => {
  it('POSTs form-urlencoded to the pinned version with the token in the Authorization header only', async () => {
    const fetchMock = answer({ id: CAMPAIGN });
    const created = await service(live).createCampaign({ name: 'LoopGate', objective: 'OUTCOME_TRAFFIC', dailyBudgetCents: 3000 });

    expect(created.id).toBe(CAMPAIGN);
    const [url, init] = call(fetchMock);
    expect(url).toBe(`https://graph.facebook.com/${META_GRAPH_VERSION}/${ACCOUNT}/campaigns`);
    expect(url).not.toContain('access_token');
    expect(url).not.toContain(TOKEN);
    expect(init.method).toBe('POST');
    expect(headerOf(init, 'Authorization')).toBe(`Bearer ${TOKEN}`);
    expect(headerOf(init, 'Content-Type')).toBe('application/x-www-form-urlencoded');
    expect(headerOf(init, 'Accept')).toBe('application/json');

    const body = formBody(init);
    expect(body.get('appsecret_proof')).toBe(PROOF);
    expect(body.get('buying_type')).toBe('AUCTION');
    expect(body.get('special_ad_categories')).toBe('[]');
    expect(body.get('status')).toBe('PAUSED');
    expect(body.get('daily_budget')).toBe('3000');
  });

  it('sends budgets as integer minor units of the account currency, never as reais', async () => {
    const fetchMock = answer({ id: CAMPAIGN });
    await service(live).createCampaign({ name: 'LoopGate', objective: 'OUTCOME_SALES', lifetimeBudgetCents: 50_000, spendCapCents: 100_000 });
    const body = formBody(call(fetchMock)[1]);
    expect(body.get('lifetime_budget')).toBe('50000');
    expect(body.get('spend_cap')).toBe('100000');
    expect(body.get('daily_budget')).toBeNull();
  });

  it('serializes targeting and promoted_object as JSON strings inside the form body', async () => {
    const fetchMock = answer({ id: ADSET });
    await service(live).createAdSet({
      name: 'LoopGate conversões',
      campaignId: CAMPAIGN,
      objective: 'OUTCOME_SALES',
      optimizationGoal: 'OFFSITE_CONVERSIONS',
      billingEvent: 'IMPRESSIONS',
      dailyBudgetCents: 3000,
      promotedPixelId: PIXEL,
      promotedCustomEventType: 'PURCHASE',
      targeting: { countries: ['BR'], ageMin: 25, ageMax: 54, interestIds: ['6003107902433'], publisherPlatforms: ['facebook', 'instagram'] },
    });

    const [url, init] = call(fetchMock);
    expect(url).toBe(`https://graph.facebook.com/${META_GRAPH_VERSION}/${ACCOUNT}/adsets`);
    const body = formBody(init);
    expect(body.get('targeting')).toMatch(/^\{/);
    const targeting = json(init, 'targeting');
    expect(targeting['geo_locations']).toEqual({ countries: ['BR'] });
    expect(targeting['age_min']).toBe(25);
    expect(targeting['flexible_spec']).toEqual([{ interests: [{ id: '6003107902433' }] }]);
    expect(targeting['publisher_platforms']).toEqual(['facebook', 'instagram']);
    expect(json(init, 'promoted_object')).toEqual({ pixel_id: PIXEL, custom_event_type: 'PURCHASE' });
  });

  it('targets the city with the radius the briefing asked for, dropping the country fallback', async () => {
    const fetchMock = answer({ id: ADSET });
    await service(live).createAdSet({
      name: 'LoopGate trafego',
      campaignId: CAMPAIGN,
      objective: 'OUTCOME_TRAFFIC',
      optimizationGoal: 'LINK_CLICKS',
      billingEvent: 'IMPRESSIONS',
      dailyBudgetCents: 3000,
      targeting: { cityTargets: [{ key: '2420379', radiusKm: 25 }], ageMin: 25, ageMax: 45 },
    });

    const [, init] = call(fetchMock);
    const targeting = json(init, 'targeting');
    expect(targeting['geo_locations']).toEqual({ cities: [{ key: '2420379', radius: 25, distance_unit: 'kilometer' }] });
  });

  it('keeps the 15km default when the city comes without a radius', async () => {
    const fetchMock = answer({ id: ADSET });
    await service(live).createAdSet({
      name: 'LoopGate trafego',
      campaignId: CAMPAIGN,
      objective: 'OUTCOME_TRAFFIC',
      optimizationGoal: 'LINK_CLICKS',
      billingEvent: 'IMPRESSIONS',
      dailyBudgetCents: 3000,
      targeting: { cityKeys: ['2420379'] },
    });

    const [, init] = call(fetchMock);
    const targeting = json(init, 'targeting');
    expect(targeting['geo_locations']).toEqual({ cities: [{ key: '2420379', radius: 15, distance_unit: 'kilometer' }] });
  });

  it('uses the configured Page and Instagram identity on the creative object_story_spec', async () => {
    const fetchMock = answer({ id: CREATIVE });
    await service({ ...live, META_IG_USER_ID: '17841400000000000' }).createVideoCreative({
      name: 'LoopGate vídeo',
      videoId: VIDEO,
      message: 'Tráfego pago sem complicação',
      link: 'https://loopgate.com.br',
    });
    const spec = json(call(fetchMock)[1], 'object_story_spec');
    expect(spec['page_id']).toBe(PAGE);
    expect(spec['instagram_user_id']).toBe('17841400000000000');
    expect((spec['video_data'] as Record<string, unknown>)['video_id']).toBe(VIDEO);
    expect((spec['video_data'] as Record<string, unknown>)['call_to_action']).toEqual({
      type: 'LEARN_MORE',
      value: { link: 'https://loopgate.com.br' },
    });
  });

  it('nests creative_id inside creative and keeps tracking_specs in the Meta dotted shape', async () => {
    const fetchMock = answer({ id: '23850000000000002' });
    await service(live).createAd({ name: 'LoopGate ad', adSetId: ADSET, creativeId: CREATIVE, trackingPixelId: PIXEL });
    const init = call(fetchMock)[1];
    expect(json(init, 'creative')).toEqual({ creative_id: CREATIVE });
    expect(JSON.parse(formBody(init).get('tracking_specs') ?? '[]')).toEqual([{ 'action.type': ['offsite_conversion'], fb_pixel: [PIXEL] }]);
  });

  it('asks insights for every field it reads and sends time_range as a JSON string of YYYY-MM-DD dates', async () => {
    const fetchMock = answer({ data: [INSIGHT_ROW] });
    await service(live).campaignInsights(CAMPAIGN, { since: '2026-12-01', until: '2026-12-07', timeIncrement: 1 });

    const [url, init] = call(fetchMock);
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
    const query = new URL(url).searchParams;
    expect(url.startsWith(`https://graph.facebook.com/${META_GRAPH_VERSION}/${CAMPAIGN}/insights?`)).toBe(true);
    expect(query.get('time_range')).toBe('{"since":"2026-12-01","until":"2026-12-07"}');
    expect(query.get('level')).toBe('campaign');
    expect(query.get('limit')).toBe('500');
    expect(query.get('time_increment')).toBe('1');
    expect(query.get('date_preset')).toBeNull();
    expect(query.get('access_token')).toBeNull();
    for (const field of ['impressions', 'reach', 'spend', 'actions', 'action_values', 'account_currency', 'campaign_id']) {
      expect(query.get('fields')?.split(',')).toContain(field);
    }
  });

  it('falls back to date_preset when no explicit period is given', async () => {
    const fetchMock = answer({ data: [] });
    await service(live).campaignInsights(CAMPAIGN);
    const query = new URL(call(fetchMock)[0]).searchParams;
    expect(query.get('date_preset')).toBe('last_30d');
    expect(query.get('time_range')).toBeNull();
  });

  it('sends a file_url upload form-encoded to graph-video.facebook.com, the documented host of the advideos edge', async () => {
    const fetchMock = answer({ id: VIDEO });
    const uploaded = await service(live).uploadVideo({ name: 'LoopGate trailer', fileUrl: 'https://cdn.loopgate.com.br/render.mp4' });
    expect(uploaded.id).toBe(VIDEO);
    const [url, init] = call(fetchMock);
    expect(url).toBe(`https://graph-video.facebook.com/${META_GRAPH_VERSION}/${ACCOUNT}/advideos`);
    expect(headerOf(init, 'Content-Type')).toBe('application/x-www-form-urlencoded');
    expect(formBody(init).get('file_url')).toBe('https://cdn.loopgate.com.br/render.mp4');
    expect(formBody(init).get('title')).toBe('LoopGate trailer');
  });

  it('streams a buffer upload as multipart to graph-video.facebook.com with the token still in the header', async () => {
    const fetchMock = answer({ id: VIDEO });
    await service(live).uploadVideo({ name: 'LoopGate trailer', buffer: Buffer.alloc(32, 7), fileName: 'meta.mp4' });
    const [url, init] = call(fetchMock);
    expect(url).toBe(`https://graph-video.facebook.com/${META_GRAPH_VERSION}/${ACCOUNT}/advideos`);
    expect(init.body).toBeInstanceOf(FormData);
    expect(headerOf(init, 'Content-Type')).toBeUndefined();
    expect(headerOf(init, 'Authorization')).toBe(`Bearer ${TOKEN}`);
    expect((init.body as FormData).get('appsecret_proof')).toBe(PROOF);
  });

  it('reads status and effective_status explicitly instead of guessing', async () => {
    const fetchMock = answer({ id: ADSET, name: 'LoopGate ad', status: 'ACTIVE', effective_status: 'ACTIVE' });
    await service(live).entityStatus(ADSET);
    const query = new URL(call(fetchMock)[0]).searchParams;
    expect(query.get('fields')?.split(',')).toEqual(['id', 'name', 'status', 'effective_status', 'issues_info']);
  });
});

describe('Graph API success payloads', () => {
  it('normalizes insight strings into integers, cents, actions and totals', async () => {
    answer({
      data: [
        INSIGHT_ROW,
        {
          ...INSIGHT_ROW,
          impressions: '800',
          reach: '600',
          clicks: '32',
          unique_clicks: '28',
          spend: '7.66',
          date_start: '2026-12-08',
          date_stop: '2026-12-14',
          actions: [{ action_type: 'link_click', value: '32' }],
        },
      ],
    });
    const report = await service(live).campaignInsights(CAMPAIGN, { since: '2026-12-01', until: '2026-12-14' });

    expect(report.empty).toBe(false);
    expect(report.rows).toHaveLength(2);
    expect(report.rows[0]?.spendCents).toBe(1234);
    expect(report.rows[0]?.impressions).toBe(1200);
    expect(report.rows[0]?.actions).toContainEqual({ actionType: 'link_click', value: 48, oneDayView: null, sevenDayClick: null });
    expect(report.rows[0]?.actions).toContainEqual({
      actionType: 'offsite_conversion.fb_pixel_purchase',
      value: 3,
      oneDayView: 1,
      sevenDayClick: 2,
    });
    expect(report.rows[0]?.actionValues[0]?.value).toBeCloseTo(249.9);
    expect(report.totals.impressions).toBe(2000);
    expect(report.totals.reach).toBe(1500);
    expect(report.totals.spendCents).toBe(2000);
    expect(report.totals.cpcCents).toBe(25);
    expect(report.totals.currency).toBe('BRL');
    expect(report.totals.actions).toContainEqual({ actionType: 'link_click', value: 80, oneDayView: null, sevenDayClick: null });
  });

  it('follows paging.cursors.after until the Graph API stops offering a next page', async () => {
    const fetchMock = queue([
      { body: { data: [INSIGHT_ROW], paging: { cursors: { before: 'B1', after: 'CURSOR_1' }, next: 'https://graph.facebook.com/next' } } },
      { body: { data: [{ ...INSIGHT_ROW, impressions: '100', clicks: '5', spend: '1.00' }], paging: { cursors: { after: 'CURSOR_2' } } } },
    ]);
    const report = await service(live).campaignInsights(CAMPAIGN, { since: '2026-12-01', until: '2026-12-14' });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new URL(call(fetchMock, 0)[0]).searchParams.get('after')).toBeNull();
    expect(new URL(call(fetchMock, 1)[0]).searchParams.get('after')).toBe('CURSOR_1');
    expect(report.rows).toHaveLength(2);
    expect(report.totals.impressions).toBe(1300);
  });

  it('treats a 200 with an empty data array as zero delivery instead of crashing or inventing numbers', async () => {
    answer({ data: [] });
    const report = await service(live).campaignInsights(CAMPAIGN, { since: '2026-12-01', until: '2026-12-07' });
    expect(report.empty).toBe(true);
    expect(report.rows).toEqual([]);
    expect(report.totals).toMatchObject({ impressions: 0, reach: 0, clicks: 0, spendCents: 0, cpcCents: 0, cpmCents: 0, ctr: 0, frequency: 0 });
    expect(report.totals.currency).toBeNull();
    expect(report.totals.actions).toEqual([]);
  });

  it('separates status from effective_status so a disapproved ad is not reported as running', async () => {
    answer({
      id: ADSET,
      name: 'LoopGate ad',
      status: 'ACTIVE',
      effective_status: 'DISAPPROVED',
      issues_info: [
        { level: 'AD', error_code: 1_815_869, error_summary: 'Anúncio reprovado', error_message: 'O criativo infringe a política de conteúdo.' },
      ],
    });
    const report = await service(live).entityStatus(ADSET);
    expect(report.status).toBe('ACTIVE');
    expect(report.effectiveStatus).toBe('DISAPPROVED');
    expect(report.deliverable).toBe(false);
    expect(report.blocked).toBe(true);
    expect(report.issues[0]?.summary).toBe('Anúncio reprovado');
  });
});

describe('Graph API error occurrences', () => {
  it('OAuthException code 190: expired or revoked token becomes 401 with code and fbtrace_id', async () => {
    graphError(
      { message: 'Error validating access token: Session has expired.', type: 'OAuthException', code: 190, error_subcode: 463, fbtrace_id: 'Abc123' },
      400,
    );
    const error = await failure(service(live).createCampaign({ name: 'LoopGate', objective: 'OUTCOME_TRAFFIC' }));
    expect(error.getStatus()).toBe(401);
    expect(error.message).toContain('code 190');
    expect(error.message).toContain('subcode 463');
    expect(error.message).toContain('Abc123');
    expect(error.message).toContain('META_SYSTEM_USER_TOKEN');
  });

  it.each([
    [458, 'app foi removido pelo usuário'],
    [460, 'senha alterada'],
    [463, 'token expirado'],
    [467, 'token invalidado'],
  ])('OAuthException code 190 error_subcode %i is always a 401, never a retry', async (subcode) => {
    const fetchMock = graphError({ message: 'Invalid OAuth 2.0 Access Token', type: 'OAuthException', code: 190, error_subcode: subcode }, 400);
    const error = await failure(service(live).campaignInsights(CAMPAIGN));
    expect(error.getStatus()).toBe(401);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('code 200: ads_management missing because the App Review is not done becomes a 403', async () => {
    graphError(
      {
        message: '(#200) Requires ads_management permission(s) to manage the object',
        type: 'OAuthException',
        code: 200,
        fbtrace_id: 'Prm001',
      },
      403,
    );
    const error = await failure(service(live).createAd({ name: 'ad', adSetId: ADSET, creativeId: CREATIVE }));
    expect(error.getStatus()).toBe(403);
    expect(error.message).toContain('ads_management');
    expect(error.message).toContain('App Review');
    expect(error.message).toContain('Prm001');
  });

  it('code 10: permission denied on the edge becomes a 403', async () => {
    graphError({ message: '(#10) Application does not have permission for this action', type: 'OAuthException', code: 10 }, 403);
    const error = await failure(service(live).pause(ADSET));
    expect(error.getStatus()).toBe(403);
    expect(error.message).toContain('permissão');
  });

  it('code 100 error_subcode 33: Meta hides a missing permission behind "does not exist" and we answer 404 saying so', async () => {
    graphError(
      {
        message: 'Unsupported get request. Object with ID does not exist, cannot be loaded due to missing permissions, or does not support this operation.',
        type: 'GraphMethodException',
        code: 100,
        error_subcode: 33,
        fbtrace_id: 'Hid033',
      },
      400,
    );
    const error = await failure(service(live).entityStatus(ADSET));
    expect(error.getStatus()).toBe(404);
    expect(error.message).toContain('não existe OU o token não tem permissão');
    expect(error.message).toContain('subcode 33');
  });

  it('code 100 without subcode 33 stays a 400 about the parameters we sent', async () => {
    graphError({ message: 'Invalid parameter', type: 'OAuthException', code: 100, error_subcode: 1_487_390 }, 400);
    const error = await failure(service(live).createCampaign({ name: 'LoopGate', objective: 'OUTCOME_TRAFFIC' }));
    expect(error.getStatus()).toBe(400);
    expect(error.message).toContain('rejeitou os parâmetros');
  });

  it('code 803: object not visible to this token becomes a 404', async () => {
    graphError({ message: '(#803) Some of the aliases you requested do not exist', code: 803 }, 400);
    const error = await failure(service(live).entityStatus(CAMPAIGN));
    expect(error.getStatus()).toBe(404);
    expect(error.message).toContain('não existe');
  });

  it('code 368: temporary policy block becomes a 403 that tells the operator to wait', async () => {
    graphError(
      {
        message: 'The action attempted has been deemed abusive or is otherwise disallowed',
        type: 'OAuthException',
        code: 368,
        error_user_title: 'Ação bloqueada temporariamente',
        error_user_msg: 'Essa ação foi bloqueada por conta das políticas de anúncios. Tente novamente mais tarde.',
        fbtrace_id: 'Pol368',
      },
      403,
    );
    const error = await failure(service(live).resume(ADSET));
    expect(error.getStatus()).toBe(403);
    expect(error.message).toContain('bloqueou temporariamente');
    expect(error.message).toContain('Ação bloqueada temporariamente');
    expect(error.message).toContain('Pol368');
  });

  it('code 613 plus X-Business-Use-Case-Usage: becomes a 429 and the next call is blocked locally, not sent', async () => {
    const usage = JSON.stringify({
      [BUSINESS]: [{ type: 'ads_management', call_count: 100, total_cputime: 98, total_time: 99, estimated_time_to_regain_access: 7 }],
    });
    const fetchMock = graphError(
      { message: '(#613) Calls to this api have exceeded the rate limit', type: 'OAuthException', code: 613, fbtrace_id: 'Rat613' },
      400,
      { 'X-Business-Use-Case-Usage': usage, 'X-Ad-Account-Usage': JSON.stringify({ acc_id_util_pct: 98.5, reset_time_duration: 120 }) },
    );
    const meta = service(live);

    const first = await failure(meta.createCampaign({ name: 'LoopGate', objective: 'OUTCOME_TRAFFIC' }));
    expect(first.getStatus()).toBe(429);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(meta.rateLimit()?.throttled).toBe(true);
    expect(meta.rateLimit()?.retryAfterMs).toBe(7 * 60_000);
    expect(meta.rateLimit()?.businessUseCase[0]?.type).toBe('ads_management');
    expect(meta.rateLimit()?.adAccount?.utilizationPct).toBe(98.5);

    const second = await failure(meta.createCampaign({ name: 'LoopGate 2', objective: 'OUTCOME_TRAFFIC' }));
    expect(second.getStatus()).toBe(429);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reads the throttling headers even on a successful response so the next call can back off', async () => {
    answer({ data: [] }, 200, {
      'X-App-Usage': JSON.stringify({ call_count: 12, total_cputime: 8, total_time: 9 }),
      'X-Ad-Account-Usage': JSON.stringify({ acc_id_util_pct: 41.2, reset_time_duration: 0, ads_api_access_tier: 'standard_access' }),
    });
    const meta = service(live);
    await meta.campaignInsights(CAMPAIGN);
    const usage = meta.rateLimit();
    expect(usage?.app?.callCount).toBe(12);
    expect(usage?.adAccount?.utilizationPct).toBe(41.2);
    expect(usage?.adAccount?.accessTier).toBe('standard_access');
    expect(usage?.throttled).toBe(false);
    expect(usage?.retryAfterMs).toBeNull();
  });

  it('code 2 with is_transient true is retried with backoff and then succeeds', async () => {
    const fetchMock = queue([
      { body: { error: { message: 'Service temporarily unavailable', type: 'OAuthException', code: 2, is_transient: true } }, status: 500 },
      { body: { data: [INSIGHT_ROW] } },
    ]);
    const report = await service(live).campaignInsights(CAMPAIGN, { since: '2026-12-01', until: '2026-12-07' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(report.rows).toHaveLength(1);
  });

  it('code 1 with is_transient true gives up as a 502 once the retries run out', async () => {
    const fetchMock = graphError({ message: 'An unknown error occurred', type: 'OAuthException', code: 1, is_transient: true }, 500);
    const error = await failure(service(live).campaignInsights(CAMPAIGN));
    expect(error.getStatus()).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('never retries a POST, because creating a campaign twice is worse than failing once', async () => {
    const fetchMock = graphError({ message: 'An unknown error occurred', code: 1, is_transient: true }, 500);
    await failure(service(live).createCampaign({ name: 'LoopGate', objective: 'OUTCOME_TRAFFIC' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('a non-JSON body from the edge becomes a 502 instead of a JSON parse crash', async () => {
    queue([{ body: null, raw: '<html><head><title>502 Bad Gateway</title></head><body>nginx</body></html>', status: 502, headers: { 'Content-Type': 'text/html' } }]);
    const error = await failure(service(live).createCampaign({ name: 'LoopGate', objective: 'OUTCOME_TRAFFIC' }));
    expect(error.getStatus()).toBe(502);
    expect(error.message).toContain('não-JSON');
  });

  it('a 200 carrying HTML instead of JSON is still an error, not a silent empty report', async () => {
    queue([{ body: null, raw: '<!doctype html><title>Sorry</title>', status: 200, headers: { 'Content-Type': 'text/html' } }]);
    const error = await failure(service(live).campaignInsights(CAMPAIGN));
    expect(error.getStatus()).toBe(502);
    expect(error.message).toContain('não-JSON');
  });

  it('a timed out request becomes a 502 that names the endpoint without leaking the token', async () => {
    const fetchMock = queue([{ body: null, reject: aborted() }]);
    const error = await failure(service(live).campaignInsights(CAMPAIGN));
    expect(error.getStatus()).toBe(502);
    expect(error.message).toContain('tempo limite');
    expect(error.message).toContain(`/${META_GRAPH_VERSION}/${CAMPAIGN}/insights`);
    expect(error.message).not.toContain(TOKEN);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('a dropped connection becomes a 502 instead of an unhandled TypeError', async () => {
    queue([{ body: null, reject: new TypeError('fetch failed') }]);
    const error = await failure(service(live).campaignInsights(CAMPAIGN));
    expect(error.getStatus()).toBe(502);
    expect(error.message).toContain('fetch failed');
  });
});

describe('secret hygiene', () => {
  it('never echoes the token or the appsecret_proof back in an error message', async () => {
    graphError(
      {
        message: `Invalid appsecret_proof=${PROOF} provided for access_token=${TOKEN}`,
        type: 'OAuthException',
        code: 190,
        fbtrace_id: 'Leak1',
      },
      400,
    );
    const error = await failure(service(live).createCampaign({ name: 'LoopGate', objective: 'OUTCOME_TRAFFIC' }));
    expect(error.message).not.toContain(TOKEN);
    expect(error.message).not.toContain(PROOF);
    expect(error.message).toContain('[redacted');
    expect(error.message).toContain('Leak1');
  });

  it('scrubs tokens, proofs and Bearer headers from any string it is handed', () => {
    expect(redactSecrets(`Authorization: Bearer ${TOKEN}`)).toBe('Authorization: Bearer [redacted]');
    expect(redactSecrets(`?access_token=${TOKEN}&fields=id`)).toBe('?access_token=[redacted]&fields=id');
    expect(redactSecrets(`proof ${PROOF}`)).toBe('proof [redacted-proof]');
    expect(redactSecrets(`bare ${TOKEN}`)).toBe('bare [redacted-token]');
  });

  it('keeps the non-JSON edge body short and scrubbed', async () => {
    queue([{ body: null, raw: `<html>token ${TOKEN}</html>`, status: 500, headers: { 'Content-Type': 'text/html' } }]);
    const error = await failure(service(live).createCampaign({ name: 'LoopGate', objective: 'OUTCOME_TRAFFIC' }));
    expect(error.message).not.toContain(TOKEN);
  });
});

describe('ad account health', () => {
  it('asks for account_status, disable_reason and funding_source_details explicitly', async () => {
    const fetchMock = answer(ACTIVE_ACCOUNT);
    const report = await service(live).account();
    const query = new URL(call(fetchMock)[0]).searchParams;
    expect(query.get('fields')?.split(',')).toContain('account_status');
    expect(query.get('fields')?.split(',')).toContain('disable_reason');
    expect(query.get('fields')?.split(',')).toContain('funding_source_details');
    expect(report.accountStatusLabel).toBe('ACTIVE');
    expect(report.usable).toBe(true);
    expect(report.currency).toBe('BRL');
    expect(report.amountSpentCents).toBe(125_000);
    expect(report.fundingSource).toBe('Mastercard *1234');
  });

  it('refuses to spend on an account with no payment method, which is the state today', async () => {
    answer({ ...ACTIVE_ACCOUNT, funding_source_details: undefined });
    const meta = service(live);
    const report = await meta.account();
    expect(report.hasFundingSource).toBe(false);
    expect(report.usable).toBe(false);
    expect(report.blockedBy).toContain('forma de pagamento');
  });

  it('reports account_status 2 DISABLED with its disable_reason and blocks the publish', async () => {
    answer({ ...ACTIVE_ACCOUNT, account_status: 2, disable_reason: 1 });
    const meta = service(live);
    const error = await failure(meta.assertAccountUsable());
    expect(error.getStatus()).toBe(403);
    expect(error.message).toContain('DISABLED');
    expect(error.message).toContain('ADS_INTEGRITY_POLICY');
  });

  it('reports account_status 3 UNSETTLED as unusable too', async () => {
    answer({ ...ACTIVE_ACCOUNT, account_status: 3 });
    const report = await service(live).account();
    expect(report.accountStatusLabel).toBe('UNSETTLED');
    expect(report.usable).toBe(false);
  });

  it('accepts IN_GRACE_PERIOD, which still delivers', async () => {
    answer({ ...ACTIVE_ACCOUNT, account_status: 9 });
    const report = await service(live).account();
    expect(report.accountStatusLabel).toBe('IN_GRACE_PERIOD');
    expect(report.usable).toBe(true);
  });
});

describe('ad video upload and processing', () => {
  it('returns the video id from /act_<id>/advideos', async () => {
    answer({ id: VIDEO });
    const uploaded = await service(live).uploadVideo({ name: 'LoopGate trailer', fileUrl: 'https://cdn.loopgate.com.br/a.mp4' });
    expect(uploaded.id).toBe(VIDEO);
  });

  it('reads status.video_status while the video is still processing', async () => {
    const fetchMock = answer({ id: VIDEO, status: { video_status: 'processing', processing_phase: { status: 'in_progress' } } });
    const status = await service(live).videoStatus(VIDEO);
    expect(new URL(call(fetchMock)[0]).searchParams.get('fields')).toBe('id,status');
    expect(status.phase).toBe('processing');
    expect(status.ready).toBe(false);
    expect(status.failed).toBe(false);
  });

  it('walks processing to ready and stops polling', async () => {
    const fetchMock = queue([
      { body: { id: VIDEO, status: { video_status: 'processing' } } },
      { body: { id: VIDEO, status: { video_status: 'processing' } } },
      { body: { id: VIDEO, status: { video_status: 'ready', processing_phase: { status: 'complete' } } } },
    ]);
    const status = await service(live).waitForVideo(VIDEO, { intervalMs: 0, timeoutMs: 2_000 });
    expect(status.ready).toBe(true);
    expect(status.phase).toBe('ready');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('surfaces a rejected video as a failure with the Meta message, without polling forever', async () => {
    const fetchMock = queue([
      { body: { id: VIDEO, status: { video_status: 'processing' } } },
      {
        body: {
          id: VIDEO,
          status: { video_status: 'error', processing_phase: { status: 'error', errors: [{ code: 2_803_401, message: 'O vídeo é muito curto.' }] } },
        },
      },
    ]);
    const error = await failure(service(live).waitForVideo(VIDEO, { intervalMs: 0, timeoutMs: 2_000 }));
    expect(error.getStatus()).toBe(400);
    expect(error.message).toContain('rejeitou o vídeo');
    expect(error.message).toContain('O vídeo é muito curto.');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('gives up with a clear message when processing outlives the budget', async () => {
    answer({ id: VIDEO, status: { video_status: 'processing' } });
    const error = await failure(service(live).waitForVideo(VIDEO, { intervalMs: 0, timeoutMs: 0 }));
    expect(error.getStatus()).toBe(400);
    expect(error.message).toContain('tempo de processamento acabou');
  });
});

describe('request coherence guards', () => {
  it('refuses two budgets on the same campaign before touching the network', async () => {
    const fetchMock = answer({ id: CAMPAIGN });
    await expect(
      service(live).createCampaign({ name: 'LoopGate', objective: 'OUTCOME_TRAFFIC', dailyBudgetCents: 1000, lifetimeBudgetCents: 5000 }),
    ).rejects.toThrow(/diário ou total/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a lifetime budget without an end_time, which the Meta would reject anyway', async () => {
    const fetchMock = answer({ id: ADSET });
    await expect(
      service(live).createAdSet({
        name: 'LoopGate',
        campaignId: CAMPAIGN,
        optimizationGoal: 'LINK_CLICKS',
        billingEvent: 'IMPRESSIONS',
        lifetimeBudgetCents: 5000,
      }),
    ).rejects.toThrow(/data de término/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a billing_event the optimization_goal does not support', async () => {
    const fetchMock = answer({ id: ADSET });
    await expect(
      service(live).createAdSet({ name: 'LoopGate', campaignId: CAMPAIGN, optimizationGoal: 'REACH', billingEvent: 'LINK_CLICKS' }),
    ).rejects.toThrow(/billing_event LINK_CLICKS/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses an optimization_goal the campaign objective does not support', async () => {
    const fetchMock = answer({ id: ADSET });
    await expect(
      service(live).createAdSet({
        name: 'LoopGate',
        campaignId: CAMPAIGN,
        objective: 'OUTCOME_AWARENESS',
        optimizationGoal: 'OFFSITE_CONVERSIONS',
        billingEvent: 'IMPRESSIONS',
      }),
    ).rejects.toThrow(/OUTCOME_AWARENESS/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses bid_amount without a bid cap strategy and a bid cap strategy without bid_amount', async () => {
    const fetchMock = answer({ id: ADSET });
    const base = { name: 'LoopGate', campaignId: CAMPAIGN, optimizationGoal: 'LINK_CLICKS', billingEvent: 'IMPRESSIONS' } as const;
    await expect(service(live).createAdSet({ ...base, bidAmountCents: 150 })).rejects.toThrow(/bid_amount só vale/);
    await expect(service(live).createAdSet({ ...base, bidStrategy: 'COST_CAP' })).rejects.toThrow(/exige bid_amount/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('requires promoted_object for conversion and lead goals', async () => {
    const fetchMock = answer({ id: ADSET });
    await expect(
      service(live).createAdSet({ name: 'LoopGate', campaignId: CAMPAIGN, optimizationGoal: 'OFFSITE_CONVERSIONS', billingEvent: 'IMPRESSIONS' }),
    ).rejects.toThrow(/pixel_id/);
    await expect(
      service(live).createAdSet({ name: 'LoopGate', campaignId: CAMPAIGN, optimizationGoal: 'LEAD_GENERATION', billingEvent: 'IMPRESSIONS' }),
    ).rejects.toThrow(/page_id/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a half filled or badly formatted period before calling the Graph API', async () => {
    const fetchMock = answer({ data: [] });
    await expect(service(live).campaignInsights(CAMPAIGN, { since: '2026-12-01' })).rejects.toThrow(/since e until/);
    await expect(service(live).campaignInsights(CAMPAIGN, { since: '01/12/2026', until: '07/12/2026' })).rejects.toThrow(/YYYY-MM-DD/);
    await expect(service(live).campaignInsights(CAMPAIGN, { since: '2026-12-09', until: '2026-12-01' })).rejects.toThrow(/maior que a final/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a video upload with no source at all', async () => {
    const fetchMock = answer({ id: VIDEO });
    await expect(service(live).uploadVideo({ name: 'LoopGate' })).rejects.toThrow(/filePath, buffer ou fileUrl/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('rate limit header parsing', () => {
  it('parses all three Meta usage headers and ignores malformed JSON', () => {
    const headers = new Headers({
      'X-App-Usage': JSON.stringify({ call_count: 5, total_cputime: 3, total_time: 4 }),
      'X-Ad-Account-Usage': 'not-json',
      'X-Business-Use-Case-Usage': JSON.stringify({ [BUSINESS]: [{ type: 'ads_insights', call_count: 10, estimated_time_to_regain_access: 0 }] }),
    });
    const usage = parseRateLimitUsage(headers);
    expect(usage.app?.callCount).toBe(5);
    expect(usage.adAccount).toBeNull();
    expect(usage.businessUseCase).toHaveLength(1);
    expect(usage.businessUseCase[0]?.type).toBe('ads_insights');
    expect(usage.throttled).toBe(false);
    expect(usage.retryAfterMs).toBeNull();
  });

  it('turns estimated_time_to_regain_access into a retry delay in milliseconds', () => {
    const usage = parseRateLimitUsage(
      new Headers({ 'X-Business-Use-Case-Usage': JSON.stringify({ [BUSINESS]: [{ type: 'ads_management', estimated_time_to_regain_access: 3 }] }) }),
    );
    expect(usage.retryAfterMs).toBe(180_000);
    expect(usage.throttled).toBe(true);
  });

  it('falls back to reset_time_duration from X-Ad-Account-Usage', () => {
    const usage = parseRateLimitUsage(new Headers({ 'X-Ad-Account-Usage': JSON.stringify({ acc_id_util_pct: 95, reset_time_duration: 60 }) }));
    expect(usage.retryAfterMs).toBe(60_000);
    expect(usage.throttled).toBe(true);
  });
});

describe('client wiring', () => {
  it('exposes the ad account path builder the whole funnel depends on', () => {
    const graph = client();
    expect(graph.accountPath('campaigns')).toBe(`${ACCOUNT}/campaigns`);
    expect(graph.accountPath('adsets')).toBe(`${ACCOUNT}/adsets`);
    expect(graph.accountPath('adcreatives')).toBe(`${ACCOUNT}/adcreatives`);
    expect(graph.accountPath('ads')).toBe(`${ACCOUNT}/ads`);
    expect(graph.accountPath('advideos')).toBe(`${ACCOUNT}/advideos`);
  });

  it('omits appsecret_proof when META_APP_SECRET is absent and says so in the readiness report', async () => {
    const fetchMock = answer({ id: CAMPAIGN });
    const noSecret = { ...live, META_APP_SECRET: '' } as NodeJS.ProcessEnv;
    const meta = service(noSecret);
    expect(meta.status().appSecretProof).toBe(false);
    await meta.createCampaign({ name: 'LoopGate', objective: 'OUTCOME_TRAFFIC' });
    expect(formBody(call(fetchMock)[1]).get('appsecret_proof')).toBeNull();
  });
});
