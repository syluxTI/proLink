import { Injectable, computed, signal, type Signal } from '@angular/core';

export interface DashboardShellHost {
  profileView: Signal<boolean>;
  toggleProfile: () => void;
}

@Injectable({ providedIn: 'root' })
export class DashboardShellIntent {
  private readonly host = signal<DashboardShellHost | null>(null);

  readonly available = computed(() => this.host() !== null);
  readonly profileView = computed(() => this.host()?.profileView() ?? false);

  register(host: DashboardShellHost): void {
    this.host.set(host);
  }

  release(host: DashboardShellHost): void {
    if (this.host() === host) this.host.set(null);
  }

  toggleProfile(): void {
    this.host()?.toggleProfile();
  }
}
