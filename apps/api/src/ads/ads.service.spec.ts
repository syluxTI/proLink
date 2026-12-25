import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpException, HttpStatus } from '@nestjs/common';
import { GOOGLE_OAUTH_TOKEN_URL, validateGoogleAdsEnv, type GoogleAdsEnv } from './ads.config.js';
import { GoogleAdsClient } from './google-ads.client.js';
import { AdsService, centsToMicros, microsToCents, toFloat, toInt64 } from './ads.service.js';
import type { GoogleAdsErrorPayload } from './google-ads.errors.js';
import type {
  AssetGroupAssetOperation,
  AssetGroupOperation,
  AssetGroupSignalOperation,
  AssetOperation,
  CampaignBudgetOperation,
  CampaignConversionGoalOperation,
  CampaignCreate,
  CampaignOperation,
} from './google-ads.types.js';

const CUSTOMER = '6090531954';
const MANAGER = '5628193164';
const CAMPAIGN = '22334455';
const BUDGET = '99887766';

const rawEnv = {
  GOOGLE_ADS_CUSTOMER_ID: CUSTOMER,
  GOOGLE_ADS_LOGIN_CUSTOMER_ID: MANAGER,
  GOOGLE_ADS_OAUTH_CLIENT_ID: '1234567890-abc.apps.googleusercontent.com',
  GOOGLE_ADS_OAUTH_CLIENT_SECRET: 'GOCSPX-super-secret',
  GOOGLE_ADS_REFRESH_TOKEN: '1//0g-refresh-token',
  GOOGLE_ADS_RETRY_BASE_MS: '0',
  GOOGLE_ADS_RETRY_MAX_MS: '0',
  GOOGLE_ADS_MAX_RETRIES: '0',
} as NodeJS.ProcessEnv;

type Reply = () => Response;

interface Call {
  url: string;
  init: RequestInit;
}

function env(overrides: Partial<GoogleAdsEnv> = {}): GoogleAdsEnv {
  return { ...validateGoogleAdsEnv(rawEnv), ...overrides };
}

function service(overrides: Partial<GoogleAdsEnv> = {}): AdsService {
  return new AdsService(new GoogleAdsClient(env(overrides)));
}

function json(body: unknown, status = 200): Reply {
  return () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function wire(...api: Reply[]): { api: () => Call[] } {
  const queue = [...api];
  const calls: Call[] = [];
  const mock = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (url === GOOGLE_OAUTH_TOKEN_URL) return new Response(JSON.stringify({ access_token: 'ya29.token', expires_in: 3599 }), { status: 200 });
    const next = queue.shift();
    if (!next) throw new Error(`fetch inesperado para ${url}`);
    return next();
  });
  vi.stubGlobal('fetch', mock);
  return { api: () => calls.filter((call) => call.url !== GOOGLE_OAUTH_TOKEN_URL) };
}

function body(call: Call): Record<string, unknown> {
  return JSON.parse(call.init.body as string) as Record<string, unknown>;
}

function query(call: Call): string {
  return String(body(call)['query']);
}

function operations(call: Call): CampaignOperation[] {
  return body(call)['operations'] as CampaignOperation[];
}

function budgetOperations(call: Call): CampaignBudgetOperation[] {
  return body(call)['operations'] as CampaignBudgetOperation[];
}

function ops<TOperation>(call: Call): TOperation[] {
  return body(call)['operations'] as TOperation[];
}

async function failure(run: () => Promise<unknown>): Promise<HttpException> {
  try {
    await run();
  } catch (error) {
    if (error instanceof HttpException) return error;
    throw error;
  }
  throw new Error('a chamada deveria ter falhado');
}

function notEnabled(): Reply {
  return json(
    {
      error: {
        code: 7,
        message: 'The caller does not have permission',
        status: 'PERMISSION_DENIED',
        details: [
          {
            '@type': 'type.googleapis.com/google.ads.googleads.v26.errors.GoogleAdsFailure',
            errors: [
              {
                errorCode: { authorizationError: 'CUSTOMER_NOT_ENABLED' },
                message: 'The customer account cannot be accessed because it is not yet enabled or has been deactivated.',
              },
            ],
            requestId: 'req-not-enabled',
          },
        ],
      },
    },
    403,
  );
}

const campaignRow = {
  campaign: {
    resourceName: `customers/${CUSTOMER}/campaigns/${CAMPAIGN}`,
    id: CAMPAIGN,
    name: 'LoopGate — Search Brasil',
    status: 'PAUSED',
    advertisingChannelType: 'SEARCH',
    startDate: '2026-12-01',
    endDate: '2037-12-30',
    campaignBudget: `customers/${CUSTOMER}/campaignBudgets/${BUDGET}`,
  },
  campaignBudget: {
    resourceName: `customers/${CUSTOMER}/campaignBudgets/${BUDGET}`,
    name: 'LoopGate — orçamento 1',
    amountMicros: '50000000',
  },
};

afterEach(() => vi.unstubAllGlobals());

describe('conversões de valores da API', () => {
  it('converte centavos e micros na escala certa (1 real = 1.000.000 micros)', () => {
    expect(centsToMicros(100)).toBe(1_000_000);
    expect(centsToMicros(5_000)).toBe(50_000_000);
    expect(microsToCents(50_000_000)).toBe(5_000);
    expect(microsToCents(1_234_567)).toBe(123);
  });

  it('lê int64 que chega como string sem concatenar nem quebrar', () => {
    expect(toInt64('1234')).toBe(1234);
    expect(toInt64('1234') + toInt64('4321')).toBe(5555);
    expect(toInt64(undefined)).toBe(0);
    expect(toInt64('')).toBe(0);
    expect(toInt64('não é número')).toBe(0);
    expect(toFloat(0.0512)).toBeCloseTo(0.0512);
    expect(toFloat('1.5')).toBe(1.5);
  });
});

describe('AdsService leitura', () => {
  it('lista as contas acessíveis convertendo resource_names em customer ids', async () => {
    wire(json({ resourceNames: [`customers/${CUSTOMER}`, `customers/${MANAGER}`] }));

    const accounts = await service().listAccessibleCustomers();

    expect(accounts).toEqual([
      { resourceName: `customers/${CUSTOMER}`, customerId: CUSTOMER },
      { resourceName: `customers/${MANAGER}`, customerId: MANAGER },
    ]);
  });

  it('consulta a conta com GAQL em snake_case e devolve a resposta em camelCase', async () => {
    const net = wire(
      json({
        results: [
          {
            customer: {
              resourceName: `customers/${CUSTOMER}`,
              id: CUSTOMER,
              descriptiveName: 'LoopGate',
              currencyCode: 'BRL',
              timeZone: 'America/Sao_Paulo',
              manager: false,
              testAccount: false,
              status: 'ENABLED',
              autoTaggingEnabled: true,
            },
          },
        ],
        fieldMask: 'customer.id,customer.descriptiveName',
      }),
    );

    const account = await service().account();

    expect(query(net.api()[0])).toBe(
      'SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone, customer.manager, customer.test_account, customer.status, customer.auto_tagging_enabled FROM customer LIMIT 1',
    );
    expect(account).toEqual({
      customerId: CUSTOMER,
      resourceName: `customers/${CUSTOMER}`,
      descriptiveName: 'LoopGate',
      currencyCode: 'BRL',
      timeZone: 'America/Sao_Paulo',
      manager: false,
      testAccount: false,
      status: 'ENABLED',
      autoTaggingEnabled: true,
    });
  });

  it('pede campaign.start_date e campaign.end_date, que são os campos que existem na v26', async () => {
    const net = wire(json({ results: [campaignRow] }));

    const campaigns = await service().campaigns();

    const gaql = query(net.api()[0]);
    expect(gaql).toContain('campaign.start_date');
    expect(gaql).toContain('campaign.end_date');
    expect(gaql).not.toContain('start_date_time');
    expect(gaql).not.toContain('end_date_time');
    expect(gaql).toContain("WHERE campaign.status != 'REMOVED'");
    expect(campaigns[0]).toEqual({
      customerId: CUSTOMER,
      campaignId: CAMPAIGN,
      resourceName: `customers/${CUSTOMER}/campaigns/${CAMPAIGN}`,
      name: 'LoopGate — Search Brasil',
      status: 'PAUSED',
      advertisingChannelType: 'SEARCH',
      startDate: '2026-12-01',
      endDate: '2037-12-30',
      budgetResourceName: `customers/${CUSTOMER}/campaignBudgets/${BUDGET}`,
      budgetName: 'LoopGate — orçamento 1',
      dailyBudgetMicros: 50_000_000,
      dailyBudgetCents: 5_000,
    });
  });

  it('busca uma campanha pelo id e recusa id não numérico antes de chamar a API', async () => {
    const net = wire(json({ results: [campaignRow] }));

    const campaign = await service().campaign(`customers/${CUSTOMER}/campaigns/${CAMPAIGN}`);

    expect(query(net.api()[0])).toContain(`WHERE campaign.id = ${CAMPAIGN} LIMIT 1`);
    expect(campaign.campaignId).toBe(CAMPAIGN);
    await expect(service().campaign('abc')).rejects.toThrow(/numérico/);
  });

  it('devolve 404 quando a campanha não existe na conta', async () => {
    wire(json({ results: [] }));

    const error = await failure(() => service().campaign(CAMPAIGN));

    expect(error.getStatus()).toBe(HttpStatus.NOT_FOUND);
  });

  it('CUSTOMER_NOT_ENABLED: é o que a conta 6090531954 responde hoje, e chega ao usuário como 403 explicando o faturamento', async () => {
    wire(notEnabled());

    const error = await failure(() => service().account());
    const payload = error.getResponse() as GoogleAdsErrorPayload;

    expect(error.getStatus()).toBe(HttpStatus.FORBIDDEN);
    expect(payload.googleAds.errors[0].code).toBe('AuthorizationError.CUSTOMER_NOT_ENABLED');
    expect(payload.googleAds.requestId).toBe('req-not-enabled');
    expect(payload.message).toMatch(/faturamento/);
    expect(payload.message).not.toMatch(/Bearer/);
  });
});

describe('AdsService criação de campanha', () => {
  const dto = {
    name: 'LoopGate Search',
    dailyBudgetCents: 5_000,
    advertisingChannelType: 'SEARCH' as const,
    biddingStrategy: 'MANUAL_CPC' as const,
    startDate: '2027-01-05',
    endDate: '2027-02-05',
  };

  it('cria o orçamento em micros e a campanha com datas YYYY-MM-DD e enums em maiúscula', async () => {
    const net = wire(
      json({ results: [{ resourceName: `customers/${CUSTOMER}/campaignBudgets/${BUDGET}` }] }),
      json({ results: [{ resourceName: `customers/${CUSTOMER}/campaigns/${CAMPAIGN}` }] }),
    );

    const created = await service().createCampaign({ ...dto });

    const budgetCall = net.api()[0];
    expect(budgetCall.url).toContain(`/customers/${CUSTOMER}/campaignBudgets:mutate`);
    expect(body(budgetCall)).toMatchObject({ partialFailure: false, validateOnly: false });
    const budgetCreate = budgetOperations(budgetCall)[0].create;
    expect(budgetCreate?.amountMicros).toBe('50000000');
    expect(typeof budgetCreate?.amountMicros).toBe('string');
    expect(budgetCreate?.deliveryMethod).toBe('STANDARD');
    expect(budgetCreate?.explicitlyShared).toBe(false);
    expect(budgetCreate?.name).toContain('LoopGate Search');

    const campaignCall = net.api()[1];
    expect(campaignCall.url).toContain(`/customers/${CUSTOMER}/campaigns:mutate`);
    const create = operations(campaignCall)[0].create as CampaignCreate;
    expect(create).toMatchObject({
      name: 'LoopGate Search',
      campaignBudget: `customers/${CUSTOMER}/campaignBudgets/${BUDGET}`,
      advertisingChannelType: 'SEARCH',
      status: 'PAUSED',
      startDate: '2027-01-05',
      endDate: '2027-02-05',
      manualCpc: {},
      networkSettings: { targetGoogleSearch: true, targetSearchNetwork: false, targetContentNetwork: false, targetPartnerSearchNetwork: false },
    });
    expect(create).not.toHaveProperty('startDateTime');
    expect(create).not.toHaveProperty('endDateTime');

    expect(created).toEqual({
      customerId: CUSTOMER,
      campaignId: CAMPAIGN,
      campaignResourceName: `customers/${CUSTOMER}/campaigns/${CAMPAIGN}`,
      budgetResourceName: `customers/${CUSTOMER}/campaignBudgets/${BUDGET}`,
      name: 'LoopGate Search',
      status: 'PAUSED',
      advertisingChannelType: 'SEARCH',
      biddingStrategy: 'MANUAL_CPC',
      startDate: '2027-01-05',
      endDate: '2027-02-05',
      dailyBudgetMicros: 50_000_000,
      dailyBudgetCents: 5_000,
    });
  });

  it('traduz a estratégia de lance para o campo que a API espera', async () => {
    const net = wire(
      json({ results: [{ resourceName: `customers/${CUSTOMER}/campaignBudgets/${BUDGET}` }] }),
      json({ results: [{ resourceName: `customers/${CUSTOMER}/campaigns/${CAMPAIGN}` }] }),
    );

    await service().createCampaign({ name: 'Cliques', dailyBudgetCents: 1_000, biddingStrategy: 'MAXIMIZE_CLICKS', advertisingChannelType: 'VIDEO' });

    const create = operations(net.api()[1])[0].create as CampaignCreate;
    expect(create.targetSpend).toEqual({});
    expect(create).not.toHaveProperty('manualCpc');
    expect(create).not.toHaveProperty('networkSettings');
    expect(create.status).toBe('PAUSED');
  });

  it('sobe a campanha habilitada só quando startPaused é explicitamente false', async () => {
    const net = wire(
      json({ results: [{ resourceName: `customers/${CUSTOMER}/campaignBudgets/${BUDGET}` }] }),
      json({ results: [{ resourceName: `customers/${CUSTOMER}/campaigns/${CAMPAIGN}` }] }),
    );

    const created = await service().createCampaign({ name: 'Ligada', dailyBudgetCents: 1_000, startPaused: false });

    expect((operations(net.api()[1])[0].create as CampaignCreate).status).toBe('ENABLED');
    expect(created.status).toBe('ENABLED');
  });

  it('recusa endDate anterior a startDate sem gastar chamada na API', async () => {
    const net = wire();

    await expect(service().createCampaign({ ...dto, startDate: '2027-03-01', endDate: '2027-02-01' })).rejects.toThrow(/endDate/);
    expect(net.api()).toHaveLength(0);
  });

  it('remove o orçamento órfão quando a criação da campanha falha', async () => {
    const net = wire(
      json({ results: [{ resourceName: `customers/${CUSTOMER}/campaignBudgets/${BUDGET}` }] }),
      json(
        {
          error: {
            code: 3,
            message: 'Request contains an invalid argument.',
            status: 'INVALID_ARGUMENT',
            details: [
              {
                '@type': 'type.googleapis.com/google.ads.googleads.v26.errors.GoogleAdsFailure',
                errors: [
                  {
                    errorCode: { requestError: 'REQUIRED_FIELD_MISSING' },
                    message: 'Required field is missing.',
                    location: { fieldPathElements: [{ fieldName: 'operations', index: 0 }, { fieldName: 'create' }, { fieldName: 'name' }] },
                  },
                ],
                requestId: 'req-missing-field',
              },
            ],
          },
        },
        400,
      ),
      json({ results: [{ resourceName: `customers/${CUSTOMER}/campaignBudgets/${BUDGET}` }] }),
    );

    const error = await failure(() => service().createCampaign({ ...dto }));
    const payload = error.getResponse() as GoogleAdsErrorPayload;

    expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(payload.googleAds.errors[0].fieldPath).toBe('operations[0].create.name');
    expect(net.api()).toHaveLength(3);
    expect(body(net.api()[2])['operations']).toEqual([{ remove: `customers/${CUSTOMER}/campaignBudgets/${BUDGET}` }]);
  });

  it('falha claro quando o mutate volta 200 sem resourceName', async () => {
    wire(json({ results: [] }));

    await expect(service().createCampaign({ ...dto })).rejects.toThrow(/resource name do orçamento/);
  });
});

describe('AdsService status da campanha', () => {
  it('pausa com update + updateMask e resourceName customers/{cid}/campaigns/{id}', async () => {
    const net = wire(json({ results: [{ resourceName: `customers/${CUSTOMER}/campaigns/${CAMPAIGN}` }] }), json({ results: [campaignRow] }));

    await service().pauseCampaign(CAMPAIGN);

    const mutate = net.api()[0];
    expect(mutate.url).toContain(`/customers/${CUSTOMER}/campaigns:mutate`);
    expect(operations(mutate)).toEqual([
      { update: { resourceName: `customers/${CUSTOMER}/campaigns/${CAMPAIGN}`, status: 'PAUSED' }, updateMask: 'status' },
    ]);
    expect(net.api()[1].url).toContain('googleAds:search');
  });

  it('retoma a campanha mandando ENABLED', async () => {
    const net = wire(json({ results: [{ resourceName: `customers/${CUSTOMER}/campaigns/${CAMPAIGN}` }] }), json({ results: [campaignRow] }));

    await service().resumeCampaign(CAMPAIGN);

    expect(operations(net.api()[0])[0].update?.status).toBe('ENABLED');
  });

  it('partialFailureError em 200 na mudança de status vira erro de verdade', async () => {
    wire(
      json({
        results: [{}],
        partialFailureError: {
          code: 3,
          message: 'Partial failure.',
          status: 'INVALID_ARGUMENT',
          details: [
            {
              '@type': 'type.googleapis.com/google.ads.googleads.v26.errors.GoogleAdsFailure',
              errors: [
                {
                  errorCode: { mutateError: 'RESOURCE_NOT_FOUND' },
                  message: 'Resource was not found.',
                  location: { fieldPathElements: [{ fieldName: 'operations', index: 0 }] },
                },
              ],
              requestId: 'req-partial',
            },
          ],
        },
      }),
    );

    const error = await failure(() => service().pauseCampaign(CAMPAIGN));
    const payload = error.getResponse() as GoogleAdsErrorPayload;

    expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(payload.googleAds.errors[0].code).toBe('MutateError.RESOURCE_NOT_FOUND');
    expect(payload.googleAds.errors[0].operationIndex).toBe(0);
  });
});

describe('AdsService métricas', () => {
  const metricsRow = (id: string, impressions: string, clicks: string, costMicros: string, date?: string) => ({
    campaign: { id, name: `Campanha ${id}`, status: 'ENABLED' },
    metrics: { impressions, clicks, costMicros, ctr: 0.0512, averageCpc: '1250000' },
    ...(date ? { segments: { date } } : {}),
  });

  it('usa searchStream, soma os int64 como número e converte micros em centavos', async () => {
    const net = wire(
      json([
        { results: [metricsRow('1', '1000', '50', '12500000')], fieldMask: 'campaign.id', requestId: 'r1' },
        { results: [metricsRow('2', '2000', '150', '37500000')], fieldMask: 'campaign.id', requestId: 'r1' },
      ]),
      json([{ results: [{ campaign: { id: '1' }, metrics: { uniqueUsers: '900', averageImpressionFrequencyPerUser: 1.5 } }] }]),
    );

    const report = await service().metrics({ startDate: '2026-12-01', endDate: '2026-12-20' });

    expect(net.api()[0].url).toContain('googleAds:searchStream');
    expect(query(net.api()[0])).toContain("WHERE segments.date BETWEEN '2026-12-01' AND '2026-12-20'");
    expect(query(net.api()[0])).toContain('metrics.cost_micros');
    expect(query(net.api()[0])).not.toContain('segments.date,');
    expect(report.rows).toHaveLength(2);
    expect(report.rows[0]).toEqual({
      campaignId: '1',
      campaignName: 'Campanha 1',
      status: 'ENABLED',
      date: null,
      impressions: 1_000,
      clicks: 50,
      costMicros: 12_500_000,
      costCents: 1_250,
      ctr: 0.0512,
      averageCpcMicros: 1_250_000,
      reach: 900,
      averageFrequency: 1.5,
    });
    expect(report.totals).toEqual({ impressions: 3_000, clicks: 200, costMicros: 50_000_000, costCents: 5_000, reach: 900 });
    expect(report.reachAvailable).toBe(true);
  });

  it('segmenta por dia quando a granularidade é DAILY e casa o alcance pela chave campanha+data', async () => {
    const net = wire(
      json([{ results: [metricsRow('1', '10', '1', '1000000', '2026-12-18'), metricsRow('1', '20', '2', '2000000', '2026-12-19')] }]),
      json([
        {
          results: [
            { campaign: { id: '1' }, segments: { date: '2026-12-18' }, metrics: { uniqueUsers: '8', averageImpressionFrequencyPerUser: 1.25 } },
            { campaign: { id: '1' }, segments: { date: '2026-12-19' }, metrics: { uniqueUsers: '15', averageImpressionFrequencyPerUser: 1.33 } },
          ],
        },
      ]),
    );

    const report = await service().metrics({ startDate: '2026-12-18', endDate: '2026-12-19', granularity: 'DAILY' });

    expect(query(net.api()[0])).toContain(', segments.date,');
    expect(report.rows.map((row) => row.date)).toEqual(['2026-12-18', '2026-12-19']);
    expect(report.rows.map((row) => row.reach)).toEqual([8, 15]);
    expect(report.totals.reach).toBe(23);
  });

  it('filtra por campanha quando o campaignId vem no dto', async () => {
    const net = wire(json([{ results: [] }]), json([{ results: [] }]));

    await service().metrics({ startDate: '2026-12-01', endDate: '2026-12-20', campaignId: CAMPAIGN });

    expect(query(net.api()[0])).toContain(`AND campaign.id = ${CAMPAIGN}`);
  });

  it('pula o alcance fora da janela de 92 dias e marca reachAvailable como false', async () => {
    const net = wire(json([{ results: [metricsRow('1', '10', '1', '1000000')] }]));

    const report = await service().metrics({ startDate: '2026-01-01', endDate: '2026-01-31' });

    expect(net.api()).toHaveLength(1);
    expect(report.reachAvailable).toBe(false);
    expect(report.rows[0].reach).toBeNull();
    expect(report.totals.reach).toBeNull();
  });

  it('degrada o alcance sem derrubar o relatório quando a métrica não é suportada', async () => {
    wire(
      json([{ results: [metricsRow('1', '10', '1', '1000000')] }]),
      json(
        {
          error: {
            code: 3,
            message: 'Request contains an invalid argument.',
            status: 'INVALID_ARGUMENT',
            details: [
              {
                '@type': 'type.googleapis.com/google.ads.googleads.v26.errors.GoogleAdsFailure',
                errors: [{ errorCode: { queryError: 'UNRECOGNIZED_FIELD' }, message: 'Unrecognized field in the query.' }],
                requestId: 'req-reach',
              },
            ],
          },
        },
        400,
      ),
    );

    const report = await service().metrics({ startDate: '2026-12-01', endDate: '2026-12-20' });

    expect(report.reachAvailable).toBe(false);
    expect(report.rows[0].impressions).toBe(10);
  });

  it('recusa datas fora do formato YYYY-MM-DD e período invertido', async () => {
    const net = wire();

    await expect(service().metrics({ startDate: '01/12/2026', endDate: '2026-12-20' })).rejects.toThrow(/YYYY-MM-DD/);
    await expect(service().metrics({ startDate: '2026-12-20', endDate: '2026-12-01' })).rejects.toThrow(/endDate/);
    expect(net.api()).toHaveLength(0);
  });
});

const ASSET_GROUP = '77665544';
const CONVERSION_ACTION = '1122334';

function assetNames(count: number, from = 1_000): string[] {
  return Array.from({ length: count }, (_value, index) => `customers/${CUSTOMER}/assets/${from + index}`);
}

function created(names: string[]): { results: { resourceName: string }[] } {
  return { results: names.map((resourceName) => ({ resourceName })) };
}

function pmaxDto(overrides: Record<string, unknown> = {}) {
  return {
    name: 'LoopGate PMax',
    dailyBudgetCents: 5_000,
    finalUrl: 'https://loopgate.com.br/planos',
    headlines: ['Automatize seu atendimento', 'Mais leads no WhatsApp', 'Teste grátis por 7 dias'],
    longHeadlines: ['A plataforma que organiza seus leads e responde na hora'],
    descriptions: ['Centralize os leads do seu time comercial.', 'Integre WhatsApp, e-mail e site em um só painel e acompanhe tudo.'],
    businessName: 'LoopGate',
    images: {
      marketing: [`customers/${CUSTOMER}/assets/900`],
      squareMarketing: ['901'],
      logo: ['902'],
    },
    ...overrides,
  } as Parameters<AdsService['createPerformanceMaxCampaign']>[0];
}

describe('AdsService Performance Max: validação antes de qualquer chamada', () => {
  const rejects = async (overrides: Record<string, unknown>, matcher: RegExp): Promise<void> => {
    const net = wire();
    await expect(service().createPerformanceMaxCampaign(pmaxDto(overrides))).rejects.toThrow(matcher);
    expect(net.api()).toHaveLength(0);
  };

  it('exige de 3 a 15 headlines', async () => {
    await rejects({ headlines: ['Só uma', 'E outra'] }, /de 3 a 15 headlines, mas foram enviadas 2/);
    await rejects({ headlines: Array.from({ length: 16 }, (_v, i) => `Headline ${i}`) }, /de 3 a 15 headlines, mas foram enviadas 16/);
  });

  it('recusa headline acima de 30 caracteres', async () => {
    await rejects(
      { headlines: ['Automatize seu atendimento', 'Essa headline tem mais de trinta caracteres', 'Teste grátis'] },
      /headlines\[1\] pode ter no máximo 30 caracteres, mas tem 43/,
    );
  });

  it('exige de 1 a 5 long headlines de no máximo 90 caracteres', async () => {
    await rejects({ longHeadlines: [] }, /de 1 a 5 long headlines, mas foram enviadas 0/);
    await rejects({ longHeadlines: ['a'.repeat(91)] }, /longHeadlines\[0\] pode ter no máximo 90 caracteres, mas tem 91/);
  });

  it('exige de 2 a 5 descriptions com a primeira em 60 caracteres e as demais em 90', async () => {
    await rejects({ descriptions: ['Uma só'] }, /de 2 a 5 descriptions, mas foram enviadas 1/);
    await rejects({ descriptions: ['a'.repeat(61), 'ok'] }, /descriptions\[0\] pode ter no máximo 60 caracteres, mas tem 61/);
    await rejects({ descriptions: ['ok', 'a'.repeat(91)] }, /descriptions\[1\] pode ter no máximo 90 caracteres, mas tem 91/);
  });

  it('exige exatamente 1 business name de no máximo 25 caracteres', async () => {
    await rejects({ businessName: '   ' }, /exatamente 1 business name/);
    await rejects({ businessName: 'a'.repeat(26) }, /businessName pode ter no máximo 25 caracteres, mas tem 26/);
  });

  it('exige pelo menos uma imagem de cada field type que a PMax cobra', async () => {
    await rejects({ images: { marketing: [], squareMarketing: ['901'], logo: ['902'] } }, /pelo menos 1 imagem MARKETING_IMAGE/);
    await rejects({ images: { marketing: ['900'], squareMarketing: [], logo: ['902'] } }, /pelo menos 1 imagem SQUARE_MARKETING_IMAGE/);
    await rejects({ images: { marketing: ['900'], squareMarketing: ['901'], logo: [] } }, /pelo menos 1 imagem LOGO/);
  });

  it('recusa url final relativa e período invertido', async () => {
    await rejects({ finalUrl: '/planos' }, /url absoluta/);
    await rejects({ startDate: '2027-03-01', endDate: '2027-02-01' }, /endDate/);
  });

  it('recusa ativo de imagem de outra conta', async () => {
    await rejects({ images: { marketing: ['customers/1234567890/assets/900'], squareMarketing: ['901'], logo: ['902'] } }, /diferente da conta/);
  });
});

describe('AdsService Performance Max: montagem do payload', () => {
  const happyPath = (): { api: () => Call[] } =>
    wire(
      json(created([`customers/${CUSTOMER}/campaignBudgets/${BUDGET}`])),
      json(created([`customers/${CUSTOMER}/campaigns/${CAMPAIGN}`])),
      json(created(assetNames(7))),
      json(created([`customers/${CUSTOMER}/assetGroups/${ASSET_GROUP}`])),
      json(created(Array.from({ length: 10 }, (_v, i) => `customers/${CUSTOMER}/assetGroupAssets/${ASSET_GROUP}~${i}`))),
      json(created([`customers/${CUSTOMER}/assetGroupSignals/${ASSET_GROUP}~1`, `customers/${CUSTOMER}/assetGroupSignals/${ASSET_GROUP}~2`])),
      json({ results: [{ conversionAction: { id: CONVERSION_ACTION, category: 'PURCHASE', origin: 'WEBSITE' } }] }),
      json(created([`customers/${CUSTOMER}/campaignConversionGoals/${CAMPAIGN}~PURCHASE~WEBSITE`])),
      json(created([`customers/${CUSTOMER}/assetGroups/${ASSET_GROUP}`])),
    );

  it('cria orçamento não compartilhado, campanha PERFORMANCE_MAX e asset group pausado, depois ativa o asset group', async () => {
    const net = happyPath();

    const result = await service().createPerformanceMaxCampaign(
      pmaxDto({ searchThemes: ['crm para whatsapp', 'automação de atendimento'], conversionActionId: CONVERSION_ACTION }),
    );

    const calls = net.api();
    expect(calls.map((call) => call.url.split(`/${CUSTOMER}/`)[1] ?? call.url.split('/').pop())).toEqual([
      'campaignBudgets:mutate',
      'campaigns:mutate',
      'assets:mutate',
      'assetGroups:mutate',
      'assetGroupAssets:mutate',
      'assetGroupSignals:mutate',
      'googleAds:search',
      'campaignConversionGoals:mutate',
      'assetGroups:mutate',
    ]);

    const budgetCreate = budgetOperations(calls[0])[0].create;
    expect(budgetCreate?.explicitlyShared).toBe(false);
    expect(budgetCreate?.amountMicros).toBe('50000000');
    expect(budgetCreate?.deliveryMethod).toBe('STANDARD');

    const campaignCreate = operations(calls[1])[0].create as CampaignCreate;
    expect(campaignCreate).toMatchObject({
      name: 'LoopGate PMax',
      campaignBudget: `customers/${CUSTOMER}/campaignBudgets/${BUDGET}`,
      advertisingChannelType: 'PERFORMANCE_MAX',
      status: 'PAUSED',
      maximizeConversions: {},
      urlExpansionOptOut: false,
    });
    expect(campaignCreate).not.toHaveProperty('networkSettings');
    expect(campaignCreate).not.toHaveProperty('manualCpc');

    const assetOps = ops<AssetOperation>(calls[2]);
    expect(assetOps).toHaveLength(7);
    expect(assetOps.every((operation) => operation.create?.type === 'TEXT')).toBe(true);
    expect(assetOps.map((operation) => operation.create?.textAsset?.text)).toEqual([
      'Automatize seu atendimento',
      'Mais leads no WhatsApp',
      'Teste grátis por 7 dias',
      'A plataforma que organiza seus leads e responde na hora',
      'Centralize os leads do seu time comercial.',
      'Integre WhatsApp, e-mail e site em um só painel e acompanhe tudo.',
      'LoopGate',
    ]);

    const assetGroupCreate = ops<AssetGroupOperation>(calls[3])[0].create;
    expect(assetGroupCreate).toMatchObject({
      campaign: `customers/${CUSTOMER}/campaigns/${CAMPAIGN}`,
      finalUrls: ['https://loopgate.com.br/planos'],
      status: 'PAUSED',
    });

    const links = ops<AssetGroupAssetOperation>(calls[4]);
    expect(links.map((link) => link.create?.fieldType)).toEqual([
      'HEADLINE',
      'HEADLINE',
      'HEADLINE',
      'LONG_HEADLINE',
      'DESCRIPTION',
      'DESCRIPTION',
      'BUSINESS_NAME',
      'MARKETING_IMAGE',
      'SQUARE_MARKETING_IMAGE',
      'LOGO',
    ]);
    expect(links.every((link) => link.create?.assetGroup === `customers/${CUSTOMER}/assetGroups/${ASSET_GROUP}`)).toBe(true);
    expect(links[7].create?.asset).toBe(`customers/${CUSTOMER}/assets/900`);
    expect(links[8].create?.asset).toBe(`customers/${CUSTOMER}/assets/901`);
    expect(links[9].create?.asset).toBe(`customers/${CUSTOMER}/assets/902`);

    expect(ops<AssetGroupSignalOperation>(calls[5]).map((signal) => signal.create?.searchTheme?.text)).toEqual([
      'crm para whatsapp',
      'automação de atendimento',
    ]);

    expect(query(calls[6])).toBe(
      `SELECT conversion_action.id, conversion_action.category, conversion_action.origin FROM conversion_action WHERE conversion_action.id = ${CONVERSION_ACTION} LIMIT 1`,
    );
    expect(ops<CampaignConversionGoalOperation>(calls[7])).toEqual([
      {
        update: { resourceName: `customers/${CUSTOMER}/campaignConversionGoals/${CAMPAIGN}~PURCHASE~WEBSITE`, biddable: true },
        updateMask: 'biddable',
      },
    ]);

    expect(ops<AssetGroupOperation>(calls[8])).toEqual([
      { update: { resourceName: `customers/${CUSTOMER}/assetGroups/${ASSET_GROUP}`, status: 'ENABLED' }, updateMask: 'status' },
    ]);

    expect(result).toMatchObject({
      customerId: CUSTOMER,
      campaignId: CAMPAIGN,
      assetGroupId: ASSET_GROUP,
      advertisingChannelType: 'PERFORMANCE_MAX',
      biddingStrategy: 'MAXIMIZE_CONVERSIONS',
      status: 'PAUSED',
      assetGroupStatus: 'ENABLED',
      dailyBudgetMicros: 50_000_000,
      finalUrl: 'https://loopgate.com.br/planos',
      linkedAssets: 10,
      conversionActionId: CONVERSION_ACTION,
    });
    expect(result.textAssets.headlines).toEqual(assetNames(3));
    expect(result.imageAssets).toEqual({
      marketing: [`customers/${CUSTOMER}/assets/900`],
      squareMarketing: [`customers/${CUSTOMER}/assets/901`],
      logo: [`customers/${CUSTOMER}/assets/902`],
    });
  });

  it('aceita MAXIMIZE_CONVERSION_VALUE como alternativa de lance', async () => {
    const net = wire(
      json(created([`customers/${CUSTOMER}/campaignBudgets/${BUDGET}`])),
      json(created([`customers/${CUSTOMER}/campaigns/${CAMPAIGN}`])),
      json(created(assetNames(7))),
      json(created([`customers/${CUSTOMER}/assetGroups/${ASSET_GROUP}`])),
      json(created(Array.from({ length: 10 }, (_v, i) => `customers/${CUSTOMER}/assetGroupAssets/${ASSET_GROUP}~${i}`))),
      json(created([`customers/${CUSTOMER}/assetGroups/${ASSET_GROUP}`])),
    );

    const result = await service().createPerformanceMaxCampaign(pmaxDto({ biddingStrategy: 'MAXIMIZE_CONVERSION_VALUE' }));

    const campaignCreate = operations(net.api()[1])[0].create as CampaignCreate;
    expect(campaignCreate.maximizeConversionValue).toEqual({});
    expect(campaignCreate).not.toHaveProperty('maximizeConversions');
    expect(result.biddingStrategy).toBe('MAXIMIZE_CONVERSION_VALUE');
    expect(result.searchThemes).toEqual([]);
    expect(result.conversionActionId).toBeNull();
  });
});

describe('AdsService Performance Max: rollback', () => {
  const invalid = (code: string): Reply =>
    json(
      {
        error: {
          code: 3,
          message: 'Request contains an invalid argument.',
          status: 'INVALID_ARGUMENT',
          details: [
            {
              '@type': 'type.googleapis.com/google.ads.googleads.v26.errors.GoogleAdsFailure',
              errors: [{ errorCode: { assetGroupError: code }, message: 'Asset group is invalid.' }],
              requestId: 'req-asset-group',
            },
          ],
        },
      },
      400,
    );

  it('remove campanha e orçamento quando a criação do asset group falha', async () => {
    const net = wire(
      json(created([`customers/${CUSTOMER}/campaignBudgets/${BUDGET}`])),
      json(created([`customers/${CUSTOMER}/campaigns/${CAMPAIGN}`])),
      json(created(assetNames(7))),
      invalid('CANNOT_ADD_ASSET_GROUP_FOR_CAMPAIGN_TYPE'),
      json(created([`customers/${CUSTOMER}/campaigns/${CAMPAIGN}`])),
      json(created([`customers/${CUSTOMER}/campaignBudgets/${BUDGET}`])),
    );

    const error = await failure(() => service().createPerformanceMaxCampaign(pmaxDto()));
    const payload = error.getResponse() as GoogleAdsErrorPayload;
    const calls = net.api();

    expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(payload.googleAds.errors[0].code).toBe('AssetGroupError.CANNOT_ADD_ASSET_GROUP_FOR_CAMPAIGN_TYPE');
    expect(calls).toHaveLength(6);
    expect(calls[4].url).toContain(`/customers/${CUSTOMER}/campaigns:mutate`);
    expect(body(calls[4])['operations']).toEqual([{ remove: `customers/${CUSTOMER}/campaigns/${CAMPAIGN}` }]);
    expect(calls[5].url).toContain(`/customers/${CUSTOMER}/campaignBudgets:mutate`);
    expect(body(calls[5])['operations']).toEqual([{ remove: `customers/${CUSTOMER}/campaignBudgets/${BUDGET}` }]);
  });

  it('remove asset group, campanha e orçamento quando a vinculação dos ativos falha', async () => {
    const net = wire(
      json(created([`customers/${CUSTOMER}/campaignBudgets/${BUDGET}`])),
      json(created([`customers/${CUSTOMER}/campaigns/${CAMPAIGN}`])),
      json(created(assetNames(7))),
      json(created([`customers/${CUSTOMER}/assetGroups/${ASSET_GROUP}`])),
      invalid('ASSET_LINK_IS_NOT_ALLOWED'),
      json(created([`customers/${CUSTOMER}/assetGroups/${ASSET_GROUP}`])),
      json(created([`customers/${CUSTOMER}/campaigns/${CAMPAIGN}`])),
      json(created([`customers/${CUSTOMER}/campaignBudgets/${BUDGET}`])),
    );

    await expect(service().createPerformanceMaxCampaign(pmaxDto())).rejects.toThrow(HttpException);
    const calls = net.api();

    expect(calls).toHaveLength(8);
    expect(body(calls[5])['operations']).toEqual([{ remove: `customers/${CUSTOMER}/assetGroups/${ASSET_GROUP}` }]);
    expect(body(calls[6])['operations']).toEqual([{ remove: `customers/${CUSTOMER}/campaigns/${CAMPAIGN}` }]);
    expect(body(calls[7])['operations']).toEqual([{ remove: `customers/${CUSTOMER}/campaignBudgets/${BUDGET}` }]);
  });

  it('mantém o erro original mesmo quando a remoção do rollback também falha', async () => {
    const net = wire(
      json(created([`customers/${CUSTOMER}/campaignBudgets/${BUDGET}`])),
      json(created([`customers/${CUSTOMER}/campaigns/${CAMPAIGN}`])),
      json(created(assetNames(7))),
      invalid('CANNOT_ADD_ASSET_GROUP_FOR_CAMPAIGN_TYPE'),
      invalid('RESOURCE_NOT_FOUND'),
      invalid('RESOURCE_NOT_FOUND'),
    );

    const error = await failure(() => service().createPerformanceMaxCampaign(pmaxDto()));

    expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect((error.getResponse() as GoogleAdsErrorPayload).googleAds.errors[0].code).toBe(
      'AssetGroupError.CANNOT_ADD_ASSET_GROUP_FOR_CAMPAIGN_TYPE',
    );
    expect(net.api()).toHaveLength(6);
  });

  it('remove o orçamento órfão quando o retorno dos ativos de texto vem incompleto', async () => {
    const net = wire(
      json(created([`customers/${CUSTOMER}/campaignBudgets/${BUDGET}`])),
      json(created([`customers/${CUSTOMER}/campaigns/${CAMPAIGN}`])),
      json(created(assetNames(3))),
      json(created([`customers/${CUSTOMER}/campaigns/${CAMPAIGN}`])),
      json(created([`customers/${CUSTOMER}/campaignBudgets/${BUDGET}`])),
    );

    await expect(service().createPerformanceMaxCampaign(pmaxDto())).rejects.toThrow(/resource name de ativos de texto/);
    expect(net.api()).toHaveLength(5);
  });
});

describe('AdsService ativos e metas de conversão', () => {
  it('cria o ativo de imagem a partir de base64 e devolve o resourceName', async () => {
    const net = wire(json(created([`customers/${CUSTOMER}/assets/900`])));

    const asset = await service().uploadImageAsset(CUSTOMER, { bytes: 'data:image/png;base64,aGVsbG8gd29ybGQh', name: 'Banner 1200x628' });

    const call = net.api()[0];
    expect(call.url).toContain(`/customers/${CUSTOMER}/assets:mutate`);
    expect(ops<AssetOperation>(call)).toEqual([{ create: { name: 'Banner 1200x628', type: 'IMAGE', imageAsset: { data: 'aGVsbG8gd29ybGQh' } } }]);
    expect(asset).toEqual({
      customerId: CUSTOMER,
      assetId: '900',
      resourceName: `customers/${CUSTOMER}/assets/900`,
      name: 'Banner 1200x628',
    });
  });

  it('recusa bytes que não são base64 e nome vazio sem chamar a API', async () => {
    const net = wire();

    await expect(service().uploadImageAsset(CUSTOMER, { bytes: 'não é base64!!', name: 'Banner' })).rejects.toThrow(/base64/);
    await expect(service().uploadImageAsset(CUSTOMER, { bytes: 'aGVsbG8=', name: '  ' })).rejects.toThrow(/nome do ativo/);
    expect(net.api()).toHaveLength(0);
  });

  it('registra sinais de tema de busca deduplicando os temas', async () => {
    const net = wire(json(created([`customers/${CUSTOMER}/assetGroupSignals/${ASSET_GROUP}~1`])));

    const signals = await service().assetGroupSignals(`customers/${CUSTOMER}/assetGroups/${ASSET_GROUP}`, ['crm whatsapp', ' crm whatsapp ', '']);

    expect(net.api()[0].url).toContain(`/customers/${CUSTOMER}/assetGroupSignals:mutate`);
    expect(ops<AssetGroupSignalOperation>(net.api()[0])).toEqual([
      { create: { assetGroup: `customers/${CUSTOMER}/assetGroups/${ASSET_GROUP}`, searchTheme: { text: 'crm whatsapp' } } },
    ]);
    expect(signals.searchThemes).toEqual(['crm whatsapp']);
  });

  it('recusa resource name de asset group fora do padrão', async () => {
    const net = wire();

    await expect(service().assetGroupSignals(`customers/${CUSTOMER}/assetGroup/${ASSET_GROUP}`, ['tema'])).rejects.toThrow(/assetGroupResourceName/);
    await expect(service().assetGroupSignals(`customers/${CUSTOMER}/assetGroups/${ASSET_GROUP}`, ['  '])).rejects.toThrow(/tema de busca/);
    expect(net.api()).toHaveLength(0);
  });

  it('lista as ações de conversão da conta com a query combinada', async () => {
    const net = wire(
      json({
        results: [
          {
            conversionAction: {
              resourceName: `customers/${CUSTOMER}/conversionActions/${CONVERSION_ACTION}`,
              id: CONVERSION_ACTION,
              name: 'Lead do formulário',
              status: 'ENABLED',
              type: 'WEBPAGE',
            },
          },
        ],
      }),
    );

    const actions = await service().listConversionActions();

    expect(query(net.api()[0])).toBe(
      'SELECT conversion_action.id, conversion_action.name, conversion_action.status, conversion_action.type FROM conversion_action',
    );
    expect(actions).toEqual([
      {
        customerId: CUSTOMER,
        conversionActionId: CONVERSION_ACTION,
        resourceName: `customers/${CUSTOMER}/conversionActions/${CONVERSION_ACTION}`,
        name: 'Lead do formulário',
        status: 'ENABLED',
        type: 'WEBPAGE',
      },
    ]);
  });

  it('monta a meta de conversão com categoria e origem da ação e manda update com updateMask', async () => {
    const net = wire(
      json({ results: [{ conversionAction: { id: CONVERSION_ACTION, category: 'SUBMIT_LEAD_FORM', origin: 'WEBSITE' } }] }),
      json(created([`customers/${CUSTOMER}/campaignConversionGoals/${CAMPAIGN}~SUBMIT_LEAD_FORM~WEBSITE`])),
    );

    const goal = await service().setCampaignConversionGoal(`customers/${CUSTOMER}/campaigns/${CAMPAIGN}`, CONVERSION_ACTION);

    expect(net.api()[1].url).toContain(`/customers/${CUSTOMER}/campaignConversionGoals:mutate`);
    expect(ops<CampaignConversionGoalOperation>(net.api()[1])[0].updateMask).toBe('biddable');
    expect(goal).toEqual({
      customerId: CUSTOMER,
      campaignResourceName: `customers/${CUSTOMER}/campaigns/${CAMPAIGN}`,
      conversionActionId: CONVERSION_ACTION,
      category: 'SUBMIT_LEAD_FORM',
      origin: 'WEBSITE',
      resourceName: `customers/${CUSTOMER}/campaignConversionGoals/${CAMPAIGN}~SUBMIT_LEAD_FORM~WEBSITE`,
      biddable: true,
    });
  });

  it('devolve 404 quando a ação de conversão não existe na conta', async () => {
    wire(json({ results: [] }));

    const error = await failure(() => service().setCampaignConversionGoal(`customers/${CUSTOMER}/campaigns/${CAMPAIGN}`, CONVERSION_ACTION));

    expect(error.getStatus()).toBe(HttpStatus.NOT_FOUND);
  });
});

describe('AdsService status da integração', () => {
  it('conta o que está configurado sem expor segredo nenhum', () => {
    expect(service().status()).toEqual({
      apiVersion: 'v26',
      credentialsConfigured: true,
      operationalAccountConfigured: true,
      loginCustomerId: MANAGER,
    });
    expect(service({ customerId: null, refreshToken: null }).status()).toMatchObject({
      credentialsConfigured: false,
      operationalAccountConfigured: false,
    });
  });
});
