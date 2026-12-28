export const FX_CURRENCIES = ['BRL', 'USD', 'EUR', 'GBP', 'JPY', 'CNY', 'SAR', 'ILS'] as const;

export type FxCurrency = (typeof FX_CURRENCIES)[number];

export type FxSource = 'provider' | 'fallback';

export interface FxRates {
  base: 'USD';
  rates: Record<FxCurrency, number>;
  fetchedAt: string;
  nextUpdateAt: string | null;
  source: FxSource;
  stale: boolean;
}

export interface FxProviderPayload {
  result?: string;
  base?: string;
  base_code?: string;
  rates?: Record<string, unknown>;
  time_last_update_unix?: number;
  time_next_update_unix?: number;
  error?: unknown;
}
