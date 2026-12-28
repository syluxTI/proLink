import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppEnv } from '../config/env.js';
import { FX_FALLBACK_RATES, FxService, normalizeFxPayload } from './fx.service.js';

const env = {
  fx: { providerUrl: 'https://fx.test/latest/USD', cacheTtlMinutes: 720 },
} as AppEnv;

const LAST_UPDATE_UNIX = 1_767_000_000;

const payload = {
  result: 'success',
  base_code: 'USD',
  time_last_update_unix: LAST_UPDATE_UNIX,
  time_next_update_unix: LAST_UPDATE_UNIX + 86_400,
  rates: { USD: 1, BRL: 5.2, EUR: 0.9, GBP: 0.78, JPY: 148.2, CNY: 7.1, SAR: 3.75, ILS: 3.6 },
};

function okResponse(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as unknown as Response;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('normalizeFxPayload', () => {
  it('keeps USD as the pivot and copies every supported currency', () => {
    const rates = normalizeFxPayload(payload);
    expect(rates?.base).toBe('USD');
    expect(rates?.rates.BRL).toBe(5.2);
    expect(rates?.rates.EUR).toBe(0.9);
    expect(rates?.source).toBe('provider');
    expect(rates?.stale).toBe(false);
    expect(rates?.fetchedAt).toBe(new Date(LAST_UPDATE_UNIX * 1000).toISOString());
  });

  it('re-bases a provider that quotes against another currency', () => {
    const rates = normalizeFxPayload({
      base: 'EUR',
      rates: { USD: 1.1, BRL: 5.5, GBP: 0.85, JPY: 160, CNY: 7.7, SAR: 4.125, ILS: 4 },
    });
    expect(rates?.rates.EUR).toBeCloseTo(1 / 1.1, 6);
    expect(rates?.rates.BRL).toBeCloseTo(5, 6);
    expect(rates?.rates.USD).toBe(1);
  });

  it('rejects payloads that miss a currency or report an error', () => {
    expect(normalizeFxPayload({ result: 'error' })).toBeNull();
    expect(normalizeFxPayload({ base_code: 'USD', rates: { BRL: 5 } })).toBeNull();
    expect(normalizeFxPayload({ base_code: 'USD', rates: { ...payload.rates, JPY: -1 } })).toBeNull();
  });
});

describe('FxService', () => {
  it('fetches once and serves the cache until the TTL expires', async () => {
    const fetchMock = vi.fn(async () => okResponse(payload));
    vi.stubGlobal('fetch', fetchMock);
    const service = new FxService(env);

    const first = await service.current(1_000);
    const second = await service.current(2_000);

    expect(first.rates.BRL).toBe(5.2);
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to the static table when the provider is unreachable and nothing was cached', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      }),
    );
    const service = new FxService(env);

    const rates = await service.current(1_000);

    expect(rates.source).toBe('fallback');
    expect(rates.stale).toBe(true);
    expect(rates.rates).toEqual(FX_FALLBACK_RATES);
  });

  it('keeps serving the last good rates, flagged stale, when a refresh fails', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(okResponse(payload))
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);
    const service = new FxService({ fx: { providerUrl: env.fx.providerUrl, cacheTtlMinutes: 5 } } as AppEnv);
    const fetchedAt = LAST_UPDATE_UNIX * 1000;

    await service.current(fetchedAt);
    const stale = await service.current(fetchedAt + 6 * 60_000);

    expect(stale.stale).toBe(true);
    expect(stale.source).toBe('provider');
    expect(stale.rates.BRL).toBe(5.2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('serves the fallback without touching the network when the provider is disabled', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const service = new FxService({ fx: { providerUrl: undefined, cacheTtlMinutes: 720 } } as AppEnv);

    const rates = await service.current();

    expect(rates.source).toBe('fallback');
    expect(rates.rates).toEqual(FX_FALLBACK_RATES);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(service.enabled).toBe(false);
  });
});
