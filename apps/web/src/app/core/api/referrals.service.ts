import { HttpClient } from '@angular/common/http';
import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './api.config';
import type { ReferralNudge, ReferralOverview, ReferralTrack } from './referrals.types';

const STORAGE_KEY = 'loopgate.referral';
const CODE_PATTERN = /^[A-Za-z0-9]{4,32}$/;

@Injectable({ providedIn: 'root' })
export class ReferralsService {
  private readonly http = inject(HttpClient);
  private readonly document = inject(DOCUMENT);
  private readonly base = `${inject(API_URL)}/referrals`;

  readonly overviewState = signal<ReferralOverview | null>(null);
  readonly creditCents = computed(() => this.overviewState()?.creditCents ?? 0);
  readonly minimumCents = computed(() => this.overviewState()?.rewardCents ?? 2000);
  private loader: Promise<ReferralOverview | null> | null = null;

  async overview(): Promise<ReferralOverview> {
    const data = await firstValueFrom(this.http.get<ReferralOverview>(this.base));
    this.overviewState.set(data);
    return data;
  }

  ensureOverview(): void {
    if (this.loader) return;
    this.loader = this.overview().catch(() => null);
  }

  reset(): void {
    this.loader = null;
    this.overviewState.set(null);
  }

  nudge(id: string): Promise<ReferralNudge> {
    return firstValueFrom(this.http.post<ReferralNudge>(`${this.base}/${id}/nudge`, null));
  }

  track(code: string): Promise<ReferralTrack> {
    return firstValueFrom(this.http.post<ReferralTrack>(`${this.base}/track`, { code }));
  }

  remember(code: string): void {
    if (!CODE_PATTERN.test(code)) return;
    try {
      this.document.defaultView?.localStorage.setItem(STORAGE_KEY, code.toUpperCase());
    } catch {
      return;
    }
  }

  pending(): string | null {
    try {
      const stored = this.document.defaultView?.localStorage.getItem(STORAGE_KEY);
      return stored && CODE_PATTERN.test(stored) ? stored : null;
    } catch {
      return null;
    }
  }

  forget(): void {
    try {
      this.document.defaultView?.localStorage.removeItem(STORAGE_KEY);
    } catch {
      return;
    }
  }
}
