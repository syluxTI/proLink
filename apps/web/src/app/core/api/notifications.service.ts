import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './api.config';
import { AuthService } from '../auth/auth.service';
import type { AppNotification, NotificationFeed } from './notifications.types';

const POLL_MS = 45_000;

@Injectable({ providedIn: 'root' })
export class NotificationsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly base = `${inject(API_URL)}/notifications`;

  private readonly feed = signal<NotificationFeed>({ items: [], unread: 0 });
  private readonly arrivals = signal(0);
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastTop: string | null = null;

  readonly items = computed<AppNotification[]>(() => this.feed().items);
  readonly unread = computed(() => this.feed().unread);
  readonly arrival = this.arrivals.asReadonly();
  readonly pendingGuests = computed(() => this.feed().items.filter((item) => item.type === 'REFERRAL_JOINED'));

  constructor() {
    effect(() => {
      if (this.auth.isAuthenticated()) this.start();
      else this.stop();
    });
  }

  async refresh(): Promise<void> {
    if (!this.auth.isAuthenticated()) return;
    try {
      this.apply(await firstValueFrom(this.http.get<NotificationFeed>(this.base)));
    } catch {
      return;
    }
  }

  async markAllRead(): Promise<void> {
    const before = this.feed();
    this.feed.set({ ...before, unread: 0, items: before.items.map((item) => ({ ...item, read: true })) });
    try {
      this.apply(await firstValueFrom(this.http.post<NotificationFeed>(`${this.base}/read`, null)), false);
    } catch {
      return;
    }
  }

  private start(): void {
    if (this.timer) return;
    void this.refresh();
    this.timer = setInterval(() => void this.refresh(), POLL_MS);
  }

  private stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.lastTop = null;
    this.feed.set({ items: [], unread: 0 });
  }

  private apply(next: NotificationFeed, announce = true): void {
    const top = next.items[0]?.id ?? null;
    const fresh = announce && top !== null && top !== this.lastTop && this.lastTop !== null;
    this.lastTop = top;
    this.feed.set(next);
    if (fresh && next.unread > 0) this.arrivals.update((count) => count + 1);
  }
}
