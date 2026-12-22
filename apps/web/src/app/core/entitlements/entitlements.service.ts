import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../api/api.config';
import type { Subscription } from '../api/billing.types';

export const CAPABILITIES = ['VISUAL_EDITING', 'AI_MEDIA_EDITING', 'AI_GENERATION'] as const;

export type Capability = (typeof CAPABILITIES)[number];

export type EntitlementsStatus = 'TRIALING' | 'ACTIVE' | 'EXPIRED' | 'CANCELED' | 'UNKNOWN';

export interface EntitlementsPayload {
  features?: Readonly<Record<string, boolean>> | readonly string[] | null;
  capabilities?: readonly string[] | Readonly<Record<string, boolean>> | null;
  allowed?: readonly string[] | null;
  status?: string | null;
  subscriptionStatus?: string | null;
  daysLeft?: number | null;
  trialDaysLeft?: number | null;
  trialDays?: number | null;
}

export interface EntitlementsState {
  capabilities: ReadonlySet<Capability>;
  status: EntitlementsStatus;
  daysLeft: number | null;
  source: 'api' | 'billing';
}

const STALE_MS = 60_000;

function isCapability(value: unknown): value is Capability {
  return typeof value === 'string' && (CAPABILITIES as readonly string[]).includes(value);
}

function readStatus(value: unknown): EntitlementsStatus {
  const text = typeof value === 'string' ? value.toUpperCase() : '';
  return text === 'TRIALING' || text === 'ACTIVE' || text === 'EXPIRED' || text === 'CANCELED' ? text : 'UNKNOWN';
}

function readNumber(...values: readonly unknown[]): number | null {
  for (const value of values) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return null;
}

export function readCapabilities(payload: EntitlementsPayload): ReadonlySet<Capability> {
  const found = new Set<Capability>();
  const raw = payload.features ?? payload.capabilities ?? payload.allowed ?? null;
  if (Array.isArray(raw)) {
    for (const item of raw) if (isCapability(item)) found.add(item);
    return found;
  }
  if (raw && typeof raw === 'object') {
    for (const [key, value] of Object.entries(raw as Record<string, boolean>)) {
      if (value === true && isCapability(key)) found.add(key);
    }
  }
  return found;
}

@Injectable({ providedIn: 'root' })
export class EntitlementsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  private readonly state = signal<EntitlementsState | null>(null);
  private readonly fetchedAt = signal(0);
  private inflight: Promise<EntitlementsState | null> | null = null;

  readonly snapshot = this.state.asReadonly();
  readonly resolved = computed(() => this.state() !== null);
  readonly status = computed<EntitlementsStatus>(() => this.state()?.status ?? 'UNKNOWN');
  readonly daysLeft = computed(() => this.state()?.daysLeft ?? null);

  can(capability: Capability): boolean {
    const current = this.state();
    if (!current) return true;
    return current.capabilities.has(capability);
  }

  locked(capability: Capability): boolean {
    const current = this.state();
    return current !== null && !current.capabilities.has(capability);
  }

  ensure(): Promise<EntitlementsState | null> {
    if (this.inflight) return this.inflight;
    if (this.state() && Date.now() - this.fetchedAt() < STALE_MS) return Promise.resolve(this.state());
    return this.load();
  }

  load(): Promise<EntitlementsState | null> {
    if (this.inflight) return this.inflight;
    this.inflight = this.fetch()
      .then((next) => {
        if (next) {
          this.state.set(next);
          this.fetchedAt.set(Date.now());
        }
        return next;
      })
      .finally(() => {
        this.inflight = null;
      });
    return this.inflight;
  }

  reset(): void {
    this.state.set(null);
    this.fetchedAt.set(0);
  }

  private async fetch(): Promise<EntitlementsState | null> {
    try {
      const payload = await firstValueFrom(this.http.get<EntitlementsPayload>(`${this.apiUrl}/billing/entitlements`));
      return {
        capabilities: readCapabilities(payload ?? {}),
        status: readStatus(payload?.status ?? payload?.subscriptionStatus),
        daysLeft: readNumber(payload?.daysLeft, payload?.trialDaysLeft, payload?.trialDays),
        source: 'api',
      };
    } catch {
      return this.fromBilling();
    }
  }

  private async fromBilling(): Promise<EntitlementsState | null> {
    try {
      const overview = await firstValueFrom(this.http.get<{ subscription: Subscription }>(`${this.apiUrl}/billing/subscription`));
      const subscription = overview?.subscription;
      if (!subscription) return null;
      const status = readStatus(subscription.status);
      const active = status === 'ACTIVE' || status === 'TRIALING';
      const plan = subscription.entitlements;
      const capabilities = new Set<Capability>();
      if (active && plan?.customBackground !== false) capabilities.add('VISUAL_EDITING');
      if (active && plan?.aiTrailers !== false) {
        capabilities.add('AI_MEDIA_EDITING');
        capabilities.add('AI_GENERATION');
      }
      return { capabilities, status, daysLeft: readNumber(subscription.daysLeft), source: 'billing' };
    } catch {
      return null;
    }
  }
}
