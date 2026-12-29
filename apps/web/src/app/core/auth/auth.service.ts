import { HttpClient, HttpContext, HttpContextToken, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, isDevMode, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../api/api.config';
import { ReferralsService } from '../api/referrals.service';
import type { ProvidersResponse, SessionResponse, SessionUser } from '../api/api.types';

export const SKIP_AUTH_REFRESH = new HttpContextToken<boolean>(() => false);

type Status = 'unknown' | 'anonymous' | 'authenticated';

const RETRY_SECONDS = 20;

export function sessionEnded(error: unknown): boolean {
  return error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403);
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly apiUrl = inject(API_URL);
  private readonly referrals = inject(ReferralsService);

  private readonly tokenSignal = signal<string | null>(null);
  private readonly userSignal = signal<SessionUser | null>(null);
  private readonly statusSignal = signal<Status>('unknown');
  private readonly providersSignal = signal<ProvidersResponse | null>(null);
  private refreshing: Promise<string | null> | null = null;
  private expiryTimer: ReturnType<typeof setTimeout> | null = null;

  readonly user = this.userSignal.asReadonly();
  readonly status = this.statusSignal.asReadonly();
  readonly providers = this.providersSignal.asReadonly();
  readonly isAuthenticated = computed(() => this.statusSignal() === 'authenticated');

  get accessToken(): string | null {
    return this.tokenSignal();
  }

  async restore(): Promise<void> {
    if (this.statusSignal() !== 'unknown') return;
    const token = await this.refresh();
    if (!token) this.statusSignal.set('anonymous');
  }

  async loadProviders(): Promise<ProvidersResponse> {
    const cached = this.providersSignal();
    if (cached) return cached;
    const providers = await firstValueFrom(this.http.get<ProvidersResponse>(`${this.apiUrl}/auth/providers`));
    this.providersSignal.set(providers);
    return providers;
  }

  async loginWithGoogle(idToken: string, nonce: string): Promise<SessionUser> {
    return this.exchange('google', { idToken, nonce, ...this.referralBody() });
  }

  async loginWithDev(email: string, name?: string): Promise<SessionUser> {
    return this.exchange('dev', { email, ...(name ? { name } : {}), ...this.referralBody() });
  }

  private referralBody(): { referralCode?: string } {
    const code = this.referrals.pending();
    return code ? { referralCode: code } : {};
  }

  async refresh(): Promise<string | null> {
    if (this.refreshing) return this.refreshing;
    this.refreshing = this.refreshOnce()
      .catch(async (error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 0) {
          await new Promise((resolve) => setTimeout(resolve, 400));
          return this.refreshOnce();
        }
        throw error;
      })
      .then((session) => {
        this.applySession(session);
        return session.accessToken;
      })
      .catch((error: unknown) => {
        if (isDevMode()) console.warn('[auth] refresh failed', error instanceof HttpErrorResponse ? `${error.status} ${JSON.stringify(error.error)}` : error);
        if (sessionEnded(error) || this.statusSignal() !== 'authenticated') {
          this.clearSession();
        } else {
          this.scheduleRefresh(RETRY_SECONDS);
        }
        return null;
      })
      .finally(() => {
        this.refreshing = null;
      });
    return this.refreshing;
  }

  private refreshOnce(): Promise<SessionResponse> {
    return firstValueFrom(
      this.http.post<SessionResponse>(`${this.apiUrl}/auth/refresh`, null, {
        withCredentials: true,
        context: new HttpContext().set(SKIP_AUTH_REFRESH, true),
      }),
    );
  }

  async logout(): Promise<void> {
    try {
      await firstValueFrom(
        this.http.post(`${this.apiUrl}/auth/logout`, null, {
          withCredentials: true,
          context: new HttpContext().set(SKIP_AUTH_REFRESH, true),
        }),
      );
    } catch {
      this.clearSession();
    }
    this.clearSession();
    await this.router.navigateByUrl('/');
  }

  patchUser(patch: Partial<SessionUser>): void {
    const current = this.userSignal();
    if (current) this.userSignal.set({ ...current, ...patch });
  }

  private async exchange(path: string, body: Record<string, unknown>): Promise<SessionUser> {
    const session = await firstValueFrom(
      this.http.post<SessionResponse>(`${this.apiUrl}/auth/${path}`, body, {
        withCredentials: true,
        context: new HttpContext().set(SKIP_AUTH_REFRESH, true),
      }),
    );
    this.applySession(session);
    this.referrals.forget();
    return session.user;
  }

  private applySession(session: SessionResponse): void {
    this.tokenSignal.set(session.accessToken);
    this.userSignal.set(session.user);
    this.statusSignal.set('authenticated');
    this.scheduleRefresh(Math.max(10, session.expiresIn - 30));
  }

  private scheduleRefresh(seconds: number): void {
    if (this.expiryTimer) clearTimeout(this.expiryTimer);
    this.expiryTimer = setTimeout(() => void this.refresh(), seconds * 1000);
  }

  private clearSession(): void {
    this.tokenSignal.set(null);
    this.userSignal.set(null);
    this.statusSignal.set('anonymous');
    if (this.expiryTimer) {
      clearTimeout(this.expiryTimer);
      this.expiryTimer = null;
    }
  }
}
