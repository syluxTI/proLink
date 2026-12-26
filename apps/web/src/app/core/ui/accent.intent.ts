import { Injectable, computed, signal, type Signal } from '@angular/core';

export const ACCENT_SWATCHES = ['#0066FF', '#5E5CE6', '#AF52DE', '#FF2D55', '#FF9500', '#34C759', '#00C7BE', '#1D1D1F'];

export interface AccentHost {
  accent: Signal<string>;
  setAccent: (color: string) => void;
}

@Injectable({ providedIn: 'root' })
export class AccentIntent {
  private readonly host = signal<AccentHost | null>(null);

  readonly swatches = ACCENT_SWATCHES;
  readonly available = computed(() => this.host() !== null);
  readonly accent = computed(() => this.host()?.accent() ?? ACCENT_SWATCHES[0]);

  register(host: AccentHost): void {
    this.host.set(host);
  }

  release(host: AccentHost): void {
    if (this.host() === host) this.host.set(null);
  }

  set(color: string): void {
    this.host()?.setAccent(color);
  }
}
