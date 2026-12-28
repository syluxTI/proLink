import { DOCUMENT } from '@angular/common';
import { Injectable, Injector, effect, inject, untracked } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { UsersService } from '../api/users.service';

const STORAGE_KEY = 'loopgate.location.recorded';
const POSITION_TIMEOUT_MS = 15_000;
const POSITION_MAX_AGE_MS = 5 * 60_000;

@Injectable({ providedIn: 'root' })
export class LocationTracker {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UsersService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private started = false;
  private inflight: Promise<void> | null = null;

  start(): void {
    if (this.started) return;
    this.started = true;
    effect(() => {
      const user = this.auth.user();
      if (!this.auth.isAuthenticated() || !user) return;
      untracked(() => void this.capture(user.id));
    }, { injector: this.injector });
  }

  private capture(userId: string): Promise<void> {
    if (this.alreadyRecorded(userId)) return Promise.resolve();
    this.inflight ??= this.request(userId).finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async request(userId: string): Promise<void> {
    const geolocation = this.document.defaultView?.navigator?.geolocation;
    if (!geolocation) return;
    const position = await new Promise<GeolocationPosition | null>((resolve) => {
      try {
        geolocation.getCurrentPosition(
          (result) => resolve(result),
          () => resolve(null),
          { enableHighAccuracy: false, timeout: POSITION_TIMEOUT_MS, maximumAge: POSITION_MAX_AGE_MS },
        );
      } catch {
        resolve(null);
      }
    });
    if (!position) return;
    if (!this.auth.isAuthenticated() || this.auth.user()?.id !== userId) return;
    try {
      await this.users.recordLocation({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        ...(Number.isFinite(position.coords.accuracy) ? { accuracy: position.coords.accuracy } : {}),
      });
      this.remember(userId);
    } catch {
      return;
    }
  }

  private alreadyRecorded(userId: string): boolean {
    try {
      return this.document.defaultView?.sessionStorage.getItem(STORAGE_KEY) === userId;
    } catch {
      return false;
    }
  }

  private remember(userId: string): void {
    try {
      this.document.defaultView?.sessionStorage.setItem(STORAGE_KEY, userId);
    } catch {
      return;
    }
  }
}
