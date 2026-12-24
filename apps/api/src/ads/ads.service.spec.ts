import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpException, HttpStatus } from '@nestjs/common';
import { GOOGLE_OAUTH_TOKEN_URL, validateGoogleAdsEnv, type GoogleAdsEnv } from './ads.config.js';
import { GoogleAdsClient } from './google-ads.client.js';
import { AdsService, centsToMicros, microsToCents, toFloat, toInt64 } from './ads.service.js';
import type { GoogleAdsErrorPayload } from './google-ads.errors.js';
import type { CampaignBudgetOperation, CampaignCreate, CampaignOperation } from './google-ads.types.js';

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
