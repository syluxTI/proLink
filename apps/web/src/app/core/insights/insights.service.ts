import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../api/api.config';
import { AuthService, SKIP_AUTH_REFRESH } from '../auth/auth.service';
import { ConsentService } from '../consent/consent.service';

export type VisitScope = 'LANDING' | 'PROFILE';

const PULSE_INTERVAL_MS = 30_000;
const PULSE_MAX_SECONDS = 60;
const IDLE_AFTER_MS = 5 * 60_000;
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;

@Injectable({ providedIn: 'root' })
export class InsightsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);
  private readonly auth = inject(AuthService);
  private readonly consent = inject(ConsentService);
  private readonly document = inject(DOCUMENT);

  private started = false;
  private countingSince: number | null = null;
  private lastInteraction = 0;

  start(): void {
    const view = this.document.defaultView;
    if (this.started || !view) return;
    this.started = true;
    this.lastInteraction = Date.now();
    this.countingSince = this.visible() ? Date.now() : null;

    const touch = () => {
      this.lastInteraction = Date.now();
      if (this.countingSince === null && this.visible()) this.countingSince = Date.now();
    };
    for (const name of ACTIVITY_EVENTS) view.addEventListener(name, touch, { passive: true, capture: true });

    this.document.addEventListener('visibilitychange', () => {
      if (this.visible()) {
        this.lastInteraction = Date.now();
        this.countingSince = Date.now();
        return;
      }
      this.flush();
      this.countingSince = null;
    });
    view.setInterval(() => this.flush(), PULSE_INTERVAL_MS);
  }

  visit(scope: VisitScope, username?: string): void {
    const view = this.document.defaultView;
    if (!view) return;
    if (this.consent.decided() && !this.consent.analyticsAllowed()) return;
    const body = {
      scope,
      ...(username ? { username } : {}),
      path: view.location.pathname.slice(0, 255),
      ...(this.document.referrer ? { referrer: this.document.referrer.slice(0, 1024) } : {}),
    };
    this.http.post<void>(`${this.apiUrl}/insights/visit`, body).subscribe({ error: () => undefined });
  }

  private visible(): boolean {
    return this.document.visibilityState === 'visible';
  }

  private flush(): void {
    const since = this.countingSince;
    if (since === null) return;
    const now = Date.now();
    if (now - this.lastInteraction > IDLE_AFTER_MS) {
      this.countingSince = null;
      return;
    }
    this.countingSince = now;
    if (!this.auth.isAuthenticated()) return;
    const seconds = Math.min(PULSE_MAX_SECONDS, Math.round((now - since) / 1000));
    if (seconds < 1) return;
    this.http
      .post<unknown>(`${this.apiUrl}/me/pulse`, { seconds }, { context: new HttpContext().set(SKIP_AUTH_REFRESH, true) })
      .subscribe({ error: () => undefined });
  }
}
