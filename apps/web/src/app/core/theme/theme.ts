import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal } from '@angular/core';

export type ThemeChoice = 'system' | 'dark' | 'light';
export type ResolvedTheme = 'dark' | 'light';

const STORAGE_KEY = 'loopgate.theme';
const CHOICES: ThemeChoice[] = ['system', 'dark', 'light'];

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly query = this.document.defaultView?.matchMedia?.('(prefers-color-scheme: light)') ?? null;

  private readonly systemLight = signal(this.query?.matches ?? false);
  private readonly selected = signal<ThemeChoice>(this.restore());

  readonly choice = this.selected.asReadonly();
  readonly resolved = computed<ResolvedTheme>(() => {
    const choice = this.selected();
    if (choice !== 'system') return choice;
    return this.systemLight() ? 'light' : 'dark';
  });

  constructor() {
    this.query?.addEventListener('change', (event) => this.systemLight.set(event.matches));
    effect(() => this.apply(this.resolved()));
  }

  set(choice: ThemeChoice): void {
    this.selected.set(choice);
    try {
      this.document.defaultView?.localStorage.setItem(STORAGE_KEY, choice);
    } catch {
      this.selected.set(choice);
    }
  }

  private apply(theme: ResolvedTheme): void {
    const root = this.document.documentElement;
    root.dataset['theme'] = theme;
    this.document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f0eee6' : '#070708');
  }

  private restore(): ThemeChoice {
    try {
      const stored = this.document.defaultView?.localStorage.getItem(STORAGE_KEY);
      return CHOICES.includes(stored as ThemeChoice) ? (stored as ThemeChoice) : 'system';
    } catch {
      return 'system';
    }
  }
}
