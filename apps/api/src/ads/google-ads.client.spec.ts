import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpException, HttpStatus } from '@nestjs/common';
import {
  GOOGLE_ADS_API_VERSION,
  GOOGLE_ADS_BASE_URL,
  GOOGLE_OAUTH_TOKEN_URL,
  validateGoogleAdsEnv,
  type GoogleAdsEnv,
} from './ads.config.js';
import { GoogleAdsClient } from './google-ads.client.js';
import type { GoogleAdsErrorPayload } from './google-ads.errors.js';
import type { CampaignRow } from './google-ads.types.js';

const CUSTOMER = '6090531954';
const MANAGER = '5628193164';
const ACCESS_TOKEN = 'ya29.a0AfH6SMB-access-token';
const REFRESH_TOKEN = '1//0g-refresh-token';

const rawEnv = {
  GOOGLE_ADS_CUSTOMER_ID: CUSTOMER,
  GOOGLE_ADS_LOGIN_CUSTOMER_ID: MANAGER,
  GOOGLE_ADS_OAUTH_CLIENT_ID: '1234567890-abc.apps.googleusercontent.com',
  GOOGLE_ADS_OAUTH_CLIENT_SECRET: 'GOCSPX-super-secret',
  GOOGLE_ADS_REFRESH_TOKEN: REFRESH_TOKEN,
  GOOGLE_ADS_RETRY_BASE_MS: '0',
  GOOGLE_ADS_RETRY_MAX_MS: '0',
  GOOGLE_ADS_MAX_RETRIES: '2',
} as NodeJS.ProcessEnv;

type Reply = (url: string, init: RequestInit) => Response | Promise<Response>;

interface Call {
  url: string;
  init: RequestInit;
}

function env(overrides: Partial<GoogleAdsEnv> = {}): GoogleAdsEnv {
  return { ...validateGoogleAdsEnv(rawEnv), ...overrides };
}

function client(overrides: Partial<GoogleAdsEnv> = {}): GoogleAdsClient {
  return new GoogleAdsClient(env(overrides));
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Reply {
  return () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

function raw(body: string, status: number, contentType = 'text/html; charset=utf-8'): Reply {
  return () => new Response(body, { status, headers: { 'Content-Type': contentType } });
}

function offline(message: string): Reply {
  return () => {
    throw new TypeError(message);
  };
}

const hangs: Reply = (_url, init) =>
  new Promise<Response>((_resolve, reject) => {
    init.signal?.addEventListener('abort', () => {
      const error = new Error('This operation was aborted');
      error.name = 'AbortError';
      reject(error);
    });
  });

const tokenReply = (): Reply => json({ access_token: ACCESS_TOKEN, expires_in: 3599, token_type: 'Bearer' });

interface Wire {
  calls: Call[];
  api: () => Call[];
  token: () => Call[];
}

function wire(options: { api?: Reply[]; token?: Reply[] } = {}): Wire {
  const api = [...(options.api ?? [])];
  const token = [...(options.token ?? [])];
  const calls: Call[] = [];
  const mock = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (url === GOOGLE_OAUTH_TOKEN_URL) {
      const next = token.shift() ?? tokenReply();
      return next(url, init);
    }
    const next = api.shift();
    if (!next) throw new Error(`fetch inesperado para ${url}`);
    return next(url, init);
  });
  vi.stubGlobal('fetch', mock);
  return {
    calls,
    api: () => calls.filter((call) => call.url !== GOOGLE_OAUTH_TOKEN_URL),
    token: () => calls.filter((call) => call.url === GOOGLE_OAUTH_TOKEN_URL),
  };
}

function headers(call: Call): Record<string, string> {
  const source = (call.init.headers ?? {}) as Record<string, string>;
  return Object.fromEntries(Object.entries(source).map(([key, value]) => [key.toLowerCase(), value]));
}

function body(call: Call): Record<string, unknown> {
  return JSON.parse(call.init.body as string) as Record<string, unknown>;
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

function payloadOf(error: HttpException): GoogleAdsErrorPayload {
  return error.getResponse() as GoogleAdsErrorPayload;
}

function adsFailure(errors: unknown[], status = 'INVALID_ARGUMENT', code = 3, message = 'Request contains an invalid argument.'): unknown {
  return {
    error: {
      code,
      message,
      status,
      details: [
        {
          '@type': `type.googleapis.com/google.ads.googleads.${GOOGLE_ADS_API_VERSION}.errors.GoogleAdsFailure`,
          errors,
          requestId: 'Ab9CdEfGhIjKlMnOpQrStU',
        },
      ],
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('ads config', () => {
  it('fixa a v26 e monta a base url a partir dela', () => {
    const config = env();
    expect(GOOGLE_ADS_API_VERSION).toBe('v26');
    expect(config.baseUrl).toBe('https://googleads.googleapis.com/v26');
    expect(GOOGLE_ADS_BASE_URL).toBe(config.baseUrl);
    expect(config.tokenUrl).toBe('https://oauth2.googleapis.com/token');
  });

  it('exige customer id de 10 dígitos e aceita a forma com hífens', () => {
    expect(validateGoogleAdsEnv({ GOOGLE_ADS_CUSTOMER_ID: '609-053-1954' } as NodeJS.ProcessEnv).customerId).toBe(CUSTOMER);
    expect(() => validateGoogleAdsEnv({ GOOGLE_ADS_CUSTOMER_ID: '12345' } as NodeJS.ProcessEnv)).toThrow(/10 digit/);
  });

  it('traz os limites de retry com padrão seguro', () => {
    const config = validateGoogleAdsEnv({} as NodeJS.ProcessEnv);
    expect(config.maxRetries).toBe(2);
    expect(config.retryBaseDelayMs).toBe(500);
    expect(config.retryMaxDelayMs).toBe(8_000);
    expect(validateGoogleAdsEnv({ GOOGLE_ADS_MAX_RETRIES: '0' } as NodeJS.ProcessEnv).maxRetries).toBe(0);
  });
});

describe('protocolo da requisição', () => {
  it('troca o refresh token por um access token em form-urlencoded e reaproveita o token', async () => {
    const net = wire({ api: [json({ resourceNames: [`customers/${CUSTOMER}`] }), json({ resourceNames: [] })] });
    const ads = client();

    await ads.listAccessibleCustomerResourceNames();
    await ads.listAccessibleCustomerResourceNames();

    expect(net.token()).toHaveLength(1);
    const token = net.token()[0];
    expect(token.init.method).toBe('POST');
    expect(headers(token)['content-type']).toBe('application/x-www-form-urlencoded');
    const form = new URLSearchParams(token.init.body as URLSearchParams);
    expect(form.get('grant_type')).toBe('refresh_token');
    expect(form.get('refresh_token')).toBe(REFRESH_TOKEN);
    expect(net.api()).toHaveLength(2);
  });

  it('lista as contas acessíveis com GET, sem corpo, sem login-customer-id e sem developer-token', async () => {
    const net = wire({ api: [json({ resourceNames: [`customers/${CUSTOMER}`, `customers/${MANAGER}`] })] });

    const names = await client().listAccessibleCustomerResourceNames();

    expect(names).toEqual([`customers/${CUSTOMER}`, `customers/${MANAGER}`]);
    const call = net.api()[0];
    expect(call.url).toBe(`https://googleads.googleapis.com/v26/customers:listAccessibleCustomers`);
    expect(call.init.method).toBe('GET');
    expect(call.init.body).toBeUndefined();
    expect(headers(call)['authorization']).toBe(`Bearer ${ACCESS_TOKEN}`);
    expect(headers(call)).not.toHaveProperty('developer-token');
    expect(headers(call)).not.toHaveProperty('login-customer-id');
  });

  it('nunca manda developer-token em nenhuma operação', async () => {
    const net = wire({ api: [json({ results: [] }), json({ results: [] }), json({ results: [] })] });
    const ads = client();

    await ads.search(CUSTOMER, 'SELECT campaign.id FROM campaign');
    await ads.searchStream(CUSTOMER, 'SELECT campaign.id FROM campaign');
    await ads.mutate(CUSTOMER, 'campaigns', []);

    for (const call of net.api()) {
      expect(Object.keys(headers(call))).not.toContain('developer-token');
    }
  });

  it('busca com POST em googleAds:search mandando query e pageSize e roteando pela MCC', async () => {
    const net = wire({ api: [json({ results: [{ campaign: { id: '1' } }], fieldMask: 'campaign.id' })] });

    await client().search<CampaignRow>(CUSTOMER, 'SELECT campaign.id FROM campaign', { pageSize: 500 });

    const call = net.api()[0];
    expect(call.url).toBe(`https://googleads.googleapis.com/v26/customers/${CUSTOMER}/googleAds:search`);
    expect(call.init.method).toBe('POST');
    expect(headers(call)['content-type']).toBe('application/json');
    expect(headers(call)['login-customer-id']).toBe(MANAGER);
    expect(body(call)).toEqual({ query: 'SELECT campaign.id FROM campaign', pageSize: 500 });
  });

  it('pagina o googleAds:search pelo nextPageToken e concatena os resultados', async () => {
    const net = wire({
      api: [
        json({ results: [{ campaign: { id: '1' } }], nextPageToken: 'page-2' }),
        json({ results: [{ campaign: { id: '2' } }] }),
      ],
    });

    const rows = await client().search<CampaignRow>(CUSTOMER, 'SELECT campaign.id FROM campaign');

    expect(rows.map((row) => row.campaign?.id)).toEqual(['1', '2']);
    expect(body(net.api()[0])['pageToken']).toBeUndefined();
    expect(body(net.api()[1])['pageToken']).toBe('page-2');
  });

  it('para de paginar no limite configurado mesmo com nextPageToken pendente', async () => {
    const net = wire({ api: [json({ results: [{ campaign: { id: '1' } }], nextPageToken: 'page-2' })] });

    const rows = await client().search<CampaignRow>(CUSTOMER, 'SELECT campaign.id FROM campaign', { maxPages: 1 });

    expect(rows).toHaveLength(1);
    expect(net.api()).toHaveLength(1);
  });

  it('usa googleAds:searchStream sem pageSize e junta os vários chunks do array', async () => {
    const net = wire({
      api: [
        json([
          { results: [{ campaign: { id: '1' } }, { campaign: { id: '2' } }], fieldMask: 'campaign.id', requestId: 'req-1' },
          { results: [{ campaign: { id: '3' } }], fieldMask: 'campaign.id', requestId: 'req-1' },
          { results: [], fieldMask: 'campaign.id', requestId: 'req-1' },
        ]),
      ],
    });

    const rows = await client().searchStream<CampaignRow>(CUSTOMER, 'SELECT campaign.id FROM campaign');

    expect(rows.map((row) => row.campaign?.id)).toEqual(['1', '2', '3']);
    const call = net.api()[0];
    expect(call.url).toBe(`https://googleads.googleapis.com/v26/customers/${CUSTOMER}/googleAds:searchStream`);
    expect(body(call)).toEqual({ query: 'SELECT campaign.id FROM campaign' });
    expect(body(call)).not.toHaveProperty('pageSize');
  });

  it('aceita o searchStream devolvido como objeto único em vez de array', async () => {
    wire({ api: [json({ results: [{ campaign: { id: '7' } }], fieldMask: 'campaign.id' })] });

    const rows = await client().searchStream<CampaignRow>(CUSTOMER, 'SELECT campaign.id FROM campaign');

    expect(rows.map((row) => row.campaign?.id)).toEqual(['7']);
  });

  it('muta com operations, partialFailure e validateOnly e devolve resourceName no formato canônico', async () => {
    const net = wire({ api: [json({ results: [{ resourceName: `customers/${CUSTOMER}/campaigns/22334455` }] })] });

    const response = await client().mutateCampaigns(CUSTOMER, [
      { update: { resourceName: `customers/${CUSTOMER}/campaigns/22334455`, status: 'PAUSED' }, updateMask: 'status' },
    ]);

    const call = net.api()[0];
    expect(call.url).toBe(`https://googleads.googleapis.com/v26/customers/${CUSTOMER}/campaigns:mutate`);
    expect(call.init.method).toBe('POST');
    expect(body(call)).toEqual({
      operations: [{ update: { resourceName: `customers/${CUSTOMER}/campaigns/22334455`, status: 'PAUSED' }, updateMask: 'status' }],
      partialFailure: false,
      validateOnly: false,
    });
    expect(response.results?.[0]?.resourceName).toBe(`customers/${CUSTOMER}/campaigns/22334455`);
  });

  it('repassa partialFailure, validateOnly e responseContentType quando pedidos', async () => {
    const net = wire({ api: [json({ results: [] })] });

    await client().mutateCampaignBudgets(
      CUSTOMER,
      [{ create: { name: 'teste', amountMicros: '1000000', deliveryMethod: 'STANDARD', explicitlyShared: false } }],
      { partialFailure: true, validateOnly: true, responseContentType: 'MUTABLE_RESOURCE' },
    );

    expect(net.api()[0].url).toBe(`https://googleads.googleapis.com/v26/customers/${CUSTOMER}/campaignBudgets:mutate`);
    expect(body(net.api()[0])).toMatchObject({ partialFailure: true, validateOnly: true, responseContentType: 'MUTABLE_RESOURCE' });
  });

  it('recusa customer id fora do formato antes de qualquer fetch', async () => {
    const net = wire();

    await expect(client().searchStream('123', 'SELECT campaign.id FROM campaign')).rejects.toThrow(/10 dígitos/);
    expect(net.calls).toHaveLength(0);
  });

  it('avisa que a conta operacional não existe quando GOOGLE_ADS_CUSTOMER_ID está vazio', () => {
    expect(() => client({ customerId: null }).resolveCustomerId()).toThrow(/GOOGLE_ADS_CUSTOMER_ID/);
  });
});

describe('ocorrências de erro da Google Ads API v26', () => {
  it('CUSTOMER_NOT_ENABLED: 403 com o caminho do faturamento', async () => {
    wire({
      api: [
        json(
          adsFailure(
            [
              {
                errorCode: { authorizationError: 'CUSTOMER_NOT_ENABLED' },
                message: 'The customer account cannot be accessed because it is not yet enabled or has been deactivated.',
              },
            ],
            'PERMISSION_DENIED',
            7,
          ),
          403,
        ),
      ],
    });

    const error = await failure(() => client().search(CUSTOMER, 'SELECT customer.id FROM customer'));
    const payload = payloadOf(error);

    expect(error.getStatus()).toBe(HttpStatus.FORBIDDEN);
    expect(payload.googleAds.errors[0].code).toBe('AuthorizationError.CUSTOMER_NOT_ENABLED');
    expect(payload.googleAds.requestId).toBe('Ab9CdEfGhIjKlMnOpQrStU');
    expect(payload.googleAds.status).toBe('PERMISSION_DENIED');
    expect(payload.googleAds.retryable).toBe(false);
    expect(payload.message).toMatch(/faturamento/);
  });

  it('AuthenticationError.NOT_ADS_USER: 401 sem tentar renovar o token à toa', async () => {
    const net = wire({
      api: [
        json(
          adsFailure(
            [{ errorCode: { authenticationError: 'NOT_ADS_USER' }, message: 'User in the cookie is not a valid Ads user.' }],
            'UNAUTHENTICATED',
            16,
          ),
          401,
        ),
      ],
    });

    const error = await failure(() => client().search(CUSTOMER, 'SELECT customer.id FROM customer'));

    expect(error.getStatus()).toBe(HttpStatus.UNAUTHORIZED);
    expect(payloadOf(error).googleAds.errors[0].code).toBe('AuthenticationError.NOT_ADS_USER');
    expect(payloadOf(error).message).toMatch(/consentimento OAuth/);
    expect(net.api()).toHaveLength(1);
    expect(net.token()).toHaveLength(1);
  });

  it('AuthorizationError.USER_PERMISSION_DENIED: 403 apontando para o login-customer-id', async () => {
    wire({
      api: [
        json(
          adsFailure(
            [{ errorCode: { authorizationError: 'USER_PERMISSION_DENIED' }, message: "User doesn't have permission to access customer." }],
            'PERMISSION_DENIED',
            7,
          ),
          403,
        ),
      ],
    });

    const error = await failure(() => client().search(CUSTOMER, 'SELECT customer.id FROM customer'));

    expect(error.getStatus()).toBe(HttpStatus.FORBIDDEN);
    expect(payloadOf(error).googleAds.errors[0].code).toBe('AuthorizationError.USER_PERMISSION_DENIED');
    expect(payloadOf(error).message).toMatch(/login-customer-id/);
  });

  it('refresh token expirado: invalid_grant na troca derruba a chamada antes de tocar na API', async () => {
    const net = wire({
      token: [json({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }, 401)],
      api: [json({ results: [] })],
    });

    const error = await failure(() => client().search(CUSTOMER, 'SELECT customer.id FROM customer'));

    expect(error.getStatus()).toBe(HttpStatus.UNAUTHORIZED);
    expect(error.message).toMatch(/invalid_grant/);
    expect(JSON.stringify(error.getResponse())).toMatch(/GOOGLE_ADS_REFRESH_TOKEN/);
    expect(net.api()).toHaveLength(0);
  });

  it('access token expirado: 401 OAUTH_TOKEN_EXPIRED renova o token e repete a chamada uma vez', async () => {
    const net = wire({
      api: [
        json(
          adsFailure(
            [{ errorCode: { authenticationError: 'OAUTH_TOKEN_EXPIRED' }, message: 'OAuth access token has expired.' }],
            'UNAUTHENTICATED',
            16,
          ),
          401,
        ),
        json({ results: [{ campaign: { id: '1' } }] }),
      ],
    });

    const rows = await client().search<CampaignRow>(CUSTOMER, 'SELECT campaign.id FROM campaign');

    expect(rows).toHaveLength(1);
    expect(net.api()).toHaveLength(2);
    expect(net.token()).toHaveLength(2);
  });

  it('RESOURCE_EXHAUSTED/RateExceededError: respeita o retryDelay e repete até dar certo', async () => {
    const net = wire({
      api: [
        json(
          adsFailure(
            [
              {
                errorCode: { quotaError: 'RESOURCE_EXHAUSTED' },
                message: 'Too many requests.',
                details: { quotaErrorDetails: { rateScope: 'ACCOUNT', rateName: 'requests per minute', retryDelay: '30s' } },
              },
            ],
            'RESOURCE_EXHAUSTED',
            8,
          ),
          429,
        ),
        json({ results: [{ campaign: { id: '1' } }] }),
      ],
    });

    const rows = await client().search<CampaignRow>(CUSTOMER, 'SELECT campaign.id FROM campaign');

    expect(rows).toHaveLength(1);
    expect(net.api()).toHaveLength(2);
  });

  it('RESOURCE_EXHAUSTED sem retries disponíveis: 429 expondo retryAfterMs para quem chamou', async () => {
    wire({
      api: [
        json(
          adsFailure(
            [
              {
                errorCode: { quotaError: 'RESOURCE_EXHAUSTED' },
                message: 'Too many requests.',
                details: { quotaErrorDetails: { rateScope: 'DEVELOPER', rateName: 'requests per day', retryDelay: '30s' } },
              },
            ],
            'RESOURCE_EXHAUSTED',
            8,
          ),
          429,
        ),
      ],
    });

    const error = await failure(() => client({ maxRetries: 0 }).search(CUSTOMER, 'SELECT campaign.id FROM campaign'));
    const payload = payloadOf(error);

    expect(error.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect(payload.googleAds.errors[0].code).toBe('QuotaError.RESOURCE_EXHAUSTED');
    expect(payload.googleAds.errors[0].retryDelayMs).toBe(30_000);
    expect(payload.googleAds.retryAfterMs).toBe(30_000);
    expect(payload.googleAds.retryable).toBe(true);
  });

  it('QuotaError.RESOURCE_TEMPORARILY_EXHAUSTED: marcado como repetível com dica de espera', async () => {
    wire({
      api: [
        json(
          adsFailure(
            [
              {
                errorCode: { quotaError: 'RESOURCE_TEMPORARILY_EXHAUSTED' },
                message: 'Resource temporarily exhausted.',
                details: { quotaErrorDetails: { rateScope: 'ACCOUNT', rateName: 'mutate requests', retryDelay: { seconds: '5', nanos: 0 } } },
              },
            ],
            'RESOURCE_EXHAUSTED',
            8,
          ),
          429,
        ),
      ],
    });

    const error = await failure(() => client({ maxRetries: 0 }).mutateCampaigns(CUSTOMER, []));
    const payload = payloadOf(error);

    expect(payload.googleAds.errors[0].code).toBe('QuotaError.RESOURCE_TEMPORARILY_EXHAUSTED');
    expect(payload.googleAds.retryAfterMs).toBe(5_000);
    expect(payload.googleAds.hint).toMatch(/retryDelay/);
  });

  it('partialFailureError: HTTP 200 com falha dentro do corpo vira erro e aponta a operação', async () => {
    wire({
      api: [
        json({
          results: [{}, { resourceName: `customers/${CUSTOMER}/campaigns/2` }],
          partialFailureError: {
            code: 3,
            message: 'Partial failure.',
            status: 'INVALID_ARGUMENT',
            details: [
              {
                '@type': `type.googleapis.com/google.ads.googleads.${GOOGLE_ADS_API_VERSION}.errors.GoogleAdsFailure`,
                errors: [
                  {
                    errorCode: { campaignError: 'DUPLICATE_CAMPAIGN_NAME' },
                    message: 'A campaign with this name already exists.',
                    location: { fieldPathElements: [{ fieldName: 'operations', index: 0 }, { fieldName: 'create' }, { fieldName: 'name' }] },
                  },
                ],
                requestId: 'Ab9CdEfGhIjKlMnOpQrStU',
              },
            ],
          },
        }),
      ],
    });

    const error = await failure(() => client().mutateCampaigns(CUSTOMER, [], { partialFailure: true }));
    const payload = payloadOf(error);

    expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(payload.googleAds.operation).toBe('campaigns:mutate');
    expect(payload.googleAds.errors[0].code).toBe('CampaignError.DUPLICATE_CAMPAIGN_NAME');
    expect(payload.googleAds.errors[0].operationIndex).toBe(0);
    expect(payload.googleAds.errors[0].fieldPath).toBe('operations[0].create.name');
    expect(payload.googleAds.requestId).toBe('Ab9CdEfGhIjKlMnOpQrStU');
  });

  it('PolicyViolationError: entrega os policyTopicEntries para quem for corrigir o criativo', async () => {
    wire({
      api: [
        json(
          adsFailure([
            {
              errorCode: { policyFindingError: 'POLICY_FINDING' },
              message: 'The resource has been disapproved since the policy summary includes policy topics of type PROHIBITED.',
              details: {
                policyFindingDetails: {
                  policyTopicEntries: [
                    { topic: 'HEALTH_IN_PERSONALIZED_ADS', type: 'PROHIBITED', evidences: [], constraints: [] },
                    { topic: 'TRADEMARKS_IN_AD_TEXT', type: 'LIMITED' },
                  ],
                },
              },
              location: { fieldPathElements: [{ fieldName: 'operations', index: 1 }, { fieldName: 'create' }] },
            },
          ]),
          400,
        ),
      ],
    });

    const error = await failure(() => client().mutateCampaigns(CUSTOMER, []));
    const payload = payloadOf(error);

    expect(error.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(payload.googleAds.errors[0].policyTopics).toEqual(['HEALTH_IN_PERSONALIZED_ADS (PROHIBITED)', 'TRADEMARKS_IN_AD_TEXT (LIMITED)']);
    expect(payload.googleAds.errors[0].operationIndex).toBe(1);
    expect(payload.message).toMatch(/política de anúncios/);
  });

  it('RequestError.REQUIRED_FIELD_MISSING: devolve o fieldPath exato que faltou', async () => {
    wire({
      api: [
        json(
          adsFailure([
            {
              errorCode: { requestError: 'REQUIRED_FIELD_MISSING' },
              message: 'Required field is missing.',
              trigger: { stringValue: 'campaign_budget' },
              location: { fieldPathElements: [{ fieldName: 'operations', index: 0 }, { fieldName: 'create' }, { fieldName: 'campaign_budget' }] },
            },
          ]),
          400,
        ),
      ],
    });

    const error = await failure(() => client().mutateCampaigns(CUSTOMER, []));
    const payload = payloadOf(error);

    expect(payload.googleAds.errors[0].code).toBe('RequestError.REQUIRED_FIELD_MISSING');
    expect(payload.googleAds.errors[0].fieldPath).toBe('operations[0].create.campaign_budget');
    expect(payload.googleAds.errors[0].trigger).toBe('campaign_budget');
    expect(payload.message).toMatch(/fieldPath/);
  });

  it('INTERNAL_ERROR 5xx: repete com backoff e segue em frente quando a segunda tentativa passa', async () => {
    const net = wire({
      api: [
        json(adsFailure([{ errorCode: { internalError: 'INTERNAL_ERROR' }, message: 'Internal error encountered.' }], 'INTERNAL', 13), 500),
        json({ results: [{ campaign: { id: '1' } }] }),
      ],
    });

    const rows = await client().search<CampaignRow>(CUSTOMER, 'SELECT campaign.id FROM campaign');

    expect(rows).toHaveLength(1);
    expect(net.api()).toHaveLength(2);
  });

  it('INTERNAL_ERROR persistente: desiste depois dos retries e devolve 503', async () => {
    const internal = json(
      adsFailure([{ errorCode: { internalError: 'INTERNAL_ERROR' }, message: 'Internal error encountered.' }], 'INTERNAL', 13),
      500,
    );
    const net = wire({ api: [internal, internal, internal] });

    const error = await failure(() => client().search(CUSTOMER, 'SELECT campaign.id FROM campaign'));

    expect(error.getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    expect(net.api()).toHaveLength(3);
    expect(payloadOf(error).googleAds.errors[0].code).toBe('InternalError.INTERNAL_ERROR');
  });

  it('HTML de proxy em 502: vira 503 limpo, sem despejar a página de erro no cliente', async () => {
    const page = raw('<html><head><title>502 Bad Gateway</title></head><body><h1>502</h1></body></html>', 502);
    wire({ api: [page, page, page] });

    const error = await failure(() => client().search(CUSTOMER, 'SELECT campaign.id FROM campaign'));
    const payload = payloadOf(error);

    expect(error.getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    expect(payload.message).toMatch(/não era JSON/);
    expect(payload.message).toMatch(/proxy/);
    expect(payload.message).not.toMatch(/<html/);
    expect(payload.googleAds.errors).toEqual([]);
  });

  it('erro de stream: chunk com error dentro de um 200 vira exceção com o status certo', async () => {
    wire({
      api: [
        json([
          { results: [{ campaign: { id: '1' } }] },
          {
            error: {
              code: 7,
              message: 'The customer account cannot be accessed because it is not yet enabled.',
              status: 'PERMISSION_DENIED',
              details: [
                {
                  '@type': `type.googleapis.com/google.ads.googleads.${GOOGLE_ADS_API_VERSION}.errors.GoogleAdsFailure`,
                  errors: [{ errorCode: { authorizationError: 'CUSTOMER_NOT_ENABLED' }, message: 'Account not enabled.' }],
                  requestId: 'stream-request-id',
                },
              ],
            },
          },
        ]),
      ],
    });

    const error = await failure(() => client().searchStream(CUSTOMER, 'SELECT campaign.id FROM campaign'));

    expect(error.getStatus()).toBe(HttpStatus.FORBIDDEN);
    expect(payloadOf(error).googleAds.operation).toBe('googleAds:searchStream');
    expect(payloadOf(error).googleAds.requestId).toBe('stream-request-id');
  });

  it('timeout: aborta na marca configurada e devolve 504', async () => {
    wire({ api: [hangs] });

    const error = await failure(() => client({ requestTimeoutMs: 15, maxRetries: 0 }).search(CUSTOMER, 'SELECT campaign.id FROM campaign'));

    expect(error.getStatus()).toBe(HttpStatus.GATEWAY_TIMEOUT);
    expect(payloadOf(error).message).toMatch(/não respondeu em 15ms/);
    expect(payloadOf(error).googleAds.retryable).toBe(true);
  });

  it('timeout com retry: a segunda tentativa ainda é feita antes de desistir', async () => {
    const net = wire({ api: [hangs, json({ results: [{ campaign: { id: '1' } }] })] });

    const rows = await client({ requestTimeoutMs: 15 }).search<CampaignRow>(CUSTOMER, 'SELECT campaign.id FROM campaign');

    expect(rows).toHaveLength(1);
    expect(net.api()).toHaveLength(2);
  });

  it('rede fora do ar: 503 com a causa, sem stack e sem token', async () => {
    const down = offline('fetch failed');
    wire({ api: [down, down, down] });

    const error = await failure(() => client().search(CUSTOMER, 'SELECT campaign.id FROM campaign'));

    expect(error.getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    expect(payloadOf(error).message).toMatch(/fetch failed/);
    expect(JSON.stringify(error.getResponse())).not.toMatch(/ya29|GOCSPX|1\/\//);
  });

  it('nunca vaza access token, refresh token nem client secret na mensagem do usuário', async () => {
    wire({
      api: [
        json(
          adsFailure([
            {
              errorCode: { authenticationError: 'OAUTH_TOKEN_INVALID' },
              message: `Invalid credentials: Bearer ${ACCESS_TOKEN} refresh_token=${REFRESH_TOKEN}`,
            },
          ]),
          400,
        ),
      ],
    });

    const error = await failure(() => client().search(CUSTOMER, 'SELECT campaign.id FROM campaign'));
    const serialized = JSON.stringify(error.getResponse());

    expect(serialized).not.toContain(ACCESS_TOKEN);
    expect(serialized).not.toContain(REFRESH_TOKEN);
    expect(serialized).toContain('[redacted]');
    expect(serialized).not.toMatch(/at .*google-ads\.client/);
  });
});
