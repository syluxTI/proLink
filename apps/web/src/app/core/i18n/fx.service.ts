import { HttpClient } from '@angular/common/http';
import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { API_URL } from '../api/api.config';

export interface FxSnapshot {
  base: 'USD';
  rates: Record<string, number>;
  fetchedAt: string;
  source: 'provider' | 'fallback';
  stale: boolean;
}

interface CachedSnapshot {
  value: FxSnapshot;
  expiresAt: number;
}

const STORAGE_KEY = 'loopgate.fx';
const TTL_MS = 6 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 4_000;

@Injectable({ providedIn: 'root' })
export class FxService {
  private readonly http = inject(HttpClient);
  private readonly document = inject(DOCUMENT);
  private readonly endpoint = `${inject(API_URL)}/fx`;

  readonly rates = signal<FxSnapshot | null>(this.restore());
  private inflight: Promise<FxSnapshot | null> | null = null;

  resolve(): Promise<FxSnapshot | null> {
    const cached = this.rates();
    if (cached) return Promise.resolve(cached);
    this.inflight ??= this.request();
    return this.inflight;
  }

  rateFor(currency: string): number | null {
    const snapshot = this.rates();
    if (!snapshot) return null;
    if (currency === snapshot.base) return 1;
    const rate = snapshot.rates[currency];
    return typeof rate === 'number' && Number.isFinite(rate) && rate > 0 ? rate : null;
  }

  convert(amount: number, from: string, to: string): number {
    if (from === to) return amount;
    const fromRate = this.rateFor(from);
    const toRate = this.rateFor(to);
    if (fromRate === null || toRate === null) return amount;
    const inUsd = amount / fromRate;
    return inUsd * toRate;
  }

  private async request(): Promise<FxSnapshot | null> {
    try {
      const response = await firstValueFrom(this.http.get<FxSnapshot>(this.endpoint).pipe(timeout(REQUEST_TIMEOUT_MS)));
      if (!response || typeof response.rates !== 'object' || response.rates === null) return null;
      const value: FxSnapshot = {
        base: 'USD',
        rates: response.rates,
        fetchedAt: response.fetchedAt ?? new Date().toISOString(),
        source: response.source ?? 'provider',
        stale: response.stale ?? false,
      };
      this.rates.set(value);
      this.persist(value);
      return value;
    } catch {
      return null;
    } finally {
      this.inflight = null;
    }
  }

  private persist(value: FxSnapshot): void {
    try {
      const payload: CachedSnapshot = { value, expiresAt: Date.now() + TTL_MS };
      this.document.defaultView?.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      return;
    }
  }

  private restore(): FxSnapshot | null {
    try {
      const raw = this.document.defaultView?.sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as CachedSnapshot;
      if (!parsed?.value?.rates || parsed.expiresAt <= Date.now()) return null;
      return parsed.value;
    } catch {
      return null;
    }
  }
}
