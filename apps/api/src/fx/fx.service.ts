import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { FX_CURRENCIES, type FxCurrency, type FxProviderPayload, type FxRates } from './fx.types.js';

export const FX_PROVIDER_TIMEOUT_MS = 4_000;
export const FX_STALE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;
const RETRY_AFTER_FAILURE_MS = 5 * 60_000;

export const FX_FALLBACK_RATES: Record<FxCurrency, number> = {
  USD: 1,
  BRL: 5.5,
  EUR: 0.92,
  GBP: 0.79,
  JPY: 150,
  CNY: 7.2,
  SAR: 3.75,
  ILS: 3.7,
};

interface CachedRates {
  value: FxRates;
  expiresAt: number;
}

export function normalizeFxPayload(payload: FxProviderPayload, now = new Date()): FxRates | null {
  if (payload.result === 'error' || payload.error) return null;
  const raw = payload.rates;
  if (!raw || typeof raw !== 'object') return null;
  const base = String(payload.base_code ?? payload.base ?? 'USD').toUpperCase();
  const read = (code: string): number | null => {
    if (code === base) return 1;
    const value = raw[code];
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
  };
  const usdPerBase = read('USD');
  if (usdPerBase === null) return null;
  const rates = {} as Record<FxCurrency, number>;
  for (const code of FX_CURRENCIES) {
    const perBase = read(code);
    if (perBase === null) return null;
    rates[code] = perBase / usdPerBase;
  }
  const fetchedAt = payload.time_last_update_unix ? new Date(payload.time_last_update_unix * 1000) : now;
  const nextUpdateAt = payload.time_next_update_unix ? new Date(payload.time_next_update_unix * 1000) : null;
  return {
    base: 'USD',
    rates,
    fetchedAt: fetchedAt.toISOString(),
    nextUpdateAt: nextUpdateAt ? nextUpdateAt.toISOString() : null,
    source: 'provider',
    stale: false,
  };
}

export function fallbackFxRates(now = new Date()): FxRates {
  return {
    base: 'USD',
    rates: { ...FX_FALLBACK_RATES },
    fetchedAt: now.toISOString(),
    nextUpdateAt: null,
    source: 'fallback',
    stale: true,
  };
}

@Injectable()
export class FxService {
  private readonly logger = new Logger(FxService.name);
  private cache: CachedRates | null = null;
  private inflight: Promise<FxRates> | null = null;

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  get enabled(): boolean {
    return Boolean(this.env.fx.providerUrl);
  }

  async current(now = Date.now()): Promise<FxRates> {
    if (this.cache && this.cache.expiresAt > now) return this.cache.value;
    if (!this.env.fx.providerUrl) return this.cache?.value ?? fallbackFxRates(new Date(now));
    this.inflight ??= this.refresh(now).finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async refresh(now: number): Promise<FxRates> {
    const fetched = await this.fetchRates();
    if (fetched) {
      this.cache = { value: fetched, expiresAt: now + this.env.fx.cacheTtlMinutes * 60_000 };
      return fetched;
    }
    const previous = this.cache?.value;
    if (previous && previous.source === 'provider' && Date.parse(previous.fetchedAt) + FX_STALE_GRACE_MS > now) {
      const stale: FxRates = { ...previous, stale: true };
      this.cache = { value: stale, expiresAt: now + RETRY_AFTER_FAILURE_MS };
      return stale;
    }
    const fallback = fallbackFxRates(new Date(now));
    this.cache = { value: fallback, expiresAt: now + RETRY_AFTER_FAILURE_MS };
    return fallback;
  }

  private async fetchRates(): Promise<FxRates | null> {
    const url = this.env.fx.providerUrl;
    if (!url) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FX_PROVIDER_TIMEOUT_MS);
    try {
      const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
      if (!response.ok) {
        this.logger.warn(`O provedor de câmbio respondeu ${response.status}`);
        return null;
      }
      const normalized = normalizeFxPayload((await response.json()) as FxProviderPayload);
      if (!normalized) this.logger.warn('O provedor de câmbio devolveu uma resposta sem as moedas esperadas');
      return normalized;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Consulta de câmbio falhou: ${message}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}
