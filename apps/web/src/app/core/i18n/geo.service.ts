import { HttpClient } from '@angular/common/http';
import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { API_URL } from '../api/api.config';

export interface GeoSnapshot {
  country: string | null;
  region: string | null;
  city: string | null;
  timezone: string | null;
  languages: string[];
  source: 'header' | 'provider' | 'none';
}

interface CachedSnapshot {
  value: GeoSnapshot;
  expiresAt: number;
}

const STORAGE_KEY = 'loopgate.geo';
const TTL_MS = 6 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 2_500;

@Injectable({ providedIn: 'root' })
export class GeoService {
  private readonly http = inject(HttpClient);
  private readonly document = inject(DOCUMENT);
  private readonly endpoint = `${inject(API_URL)}/geo`;

  readonly snapshot = signal<GeoSnapshot | null>(this.restore());
  private inflight: Promise<GeoSnapshot | null> | null = null;

  resolve(): Promise<GeoSnapshot | null> {
    const cached = this.snapshot();
    if (cached) return Promise.resolve(cached);
    this.inflight ??= this.request();
    return this.inflight;
  }

  get timezone(): string | null {
    return this.snapshot()?.timezone ?? this.browserTimezone();
  }

  browserTimezone(): string | null {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
    } catch {
      return null;
    }
  }

  private async request(): Promise<GeoSnapshot | null> {
    try {
      const response = await firstValueFrom(this.http.get<GeoSnapshot>(this.endpoint).pipe(timeout(REQUEST_TIMEOUT_MS)));
      const value: GeoSnapshot = {
        country: response.country ?? null,
        region: response.region ?? null,
        city: response.city ?? null,
        timezone: response.timezone ?? this.browserTimezone(),
        languages: Array.isArray(response.languages) ? response.languages : [],
        source: response.source ?? 'none',
      };
      this.snapshot.set(value);
      this.persist(value);
      return value;
    } catch {
      return null;
    } finally {
      this.inflight = null;
    }
  }

  private persist(value: GeoSnapshot): void {
    try {
      const payload: CachedSnapshot = { value, expiresAt: Date.now() + TTL_MS };
      this.document.defaultView?.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      return;
    }
  }

  private restore(): GeoSnapshot | null {
    try {
      const raw = this.document.defaultView?.sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<CachedSnapshot>;
      if (!parsed.value || typeof parsed.expiresAt !== 'number' || parsed.expiresAt < Date.now()) return null;
      return parsed.value;
    } catch {
      return null;
    }
  }
}
