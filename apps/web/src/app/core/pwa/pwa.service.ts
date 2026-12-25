import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { devicePlatform, InAppBrowserService, type DevicePlatform } from '../auth/in-app-browser';

export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

export interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface InstallBridge {
  event: InstallPromptEvent | null;
  installed: boolean;
}

interface InviteMemory {
  dismissed: number;
  lastAt: number;
  installed: boolean;
}

const STORAGE_KEY = 'loopgate.pwa.invite';
const SNOOZE_MS = [12 * 60 * 60 * 1000, 7 * 24 * 60 * 60 * 1000, 45 * 24 * 60 * 60 * 1000];
const EMPTY: InviteMemory = { dismissed: 0, lastAt: 0, installed: false };

@Injectable({ providedIn: 'root' })
export class PwaService {
  private readonly document = inject(DOCUMENT);
  private readonly inApp = inject(InAppBrowserService);
  private readonly view = this.document.defaultView;

  private readonly bridge = (this.view as (Window & { __lgInstall?: InstallBridge }) | null)?.__lgInstall ?? null;
  private readonly promptEvent = signal<InstallPromptEvent | null>(this.bridge?.event ?? null);
  private readonly memory = signal<InviteMemory>(this.restore());
  private readonly installedNow = signal(this.bridge?.installed ?? false);

  readonly platform = computed<DevicePlatform>(() => devicePlatform(this.view?.navigator.userAgent ?? ''));
  readonly nativePrompt = computed(() => this.promptEvent() !== null);
  readonly standalone = signal(this.detectStandalone());
  readonly installed = computed(() => this.standalone() || this.installedNow() || this.memory().installed);

  readonly offerable = computed(() => {
    if (this.installed()) return false;
    if (this.inApp.blocked()) return false;
    if (this.platform() === 'other') return this.nativePrompt();
    return true;
  });

  readonly dueNow = computed(() => this.offerable() && !this.snoozed());

  constructor() {
    this.view?.addEventListener('lg:install-ready', () => this.promptEvent.set(this.bridge?.event ?? null));
    this.view?.addEventListener('lg:installed', () => {
      this.promptEvent.set(null);
      this.installedNow.set(true);
      this.save({ ...this.memory(), installed: true });
    });
    const query = this.view?.matchMedia?.('(display-mode: standalone)');
    query?.addEventListener?.('change', (event) => {
      if (event.matches) this.standalone.set(true);
    });
  }

  async install(): Promise<InstallOutcome> {
    const event = this.promptEvent();
    if (!event) return 'unavailable';
    try {
      await event.prompt();
      const choice = await event.userChoice;
      this.promptEvent.set(null);
      if (choice.outcome === 'accepted') this.save({ ...this.memory(), installed: true });
      else this.snooze();
      return choice.outcome;
    } catch {
      this.promptEvent.set(null);
      return 'unavailable';
    }
  }

  snooze(): void {
    const current = this.memory();
    this.save({ ...current, dismissed: current.dismissed + 1, lastAt: Date.now() });
  }

  acknowledge(): void {
    const current = this.memory();
    this.save({ ...current, dismissed: Math.max(current.dismissed, SNOOZE_MS.length - 1), lastAt: Date.now() });
  }

  private snoozed(): boolean {
    const { dismissed, lastAt } = this.memory();
    if (!lastAt) return false;
    const wait = SNOOZE_MS[Math.min(dismissed, SNOOZE_MS.length - 1)];
    return Date.now() - lastAt < wait;
  }

  private detectStandalone(): boolean {
    const view = this.view;
    if (!view) return false;
    if ((view.navigator as Navigator & { standalone?: boolean }).standalone === true) return true;
    const modes = ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'];
    return modes.some((mode) => view.matchMedia?.(`(display-mode: ${mode})`).matches === true);
  }

  private restore(): InviteMemory {
    try {
      const raw = this.view?.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...EMPTY };
      const parsed = JSON.parse(raw) as Partial<InviteMemory>;
      return {
        dismissed: Number(parsed.dismissed) || 0,
        lastAt: Number(parsed.lastAt) || 0,
        installed: parsed.installed === true,
      };
    } catch {
      return { ...EMPTY };
    }
  }

  private save(next: InviteMemory): void {
    this.memory.set(next);
    try {
      this.view?.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      return;
    }
  }
}
