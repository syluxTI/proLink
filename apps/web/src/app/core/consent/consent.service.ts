import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';

export type ConsentCategory = 'analytics' | 'ads';

export interface ConsentChoice {
  analytics: boolean;
  ads: boolean;
}

export interface ConsentRecord {
  version: number;
  at: string;
  choice: ConsentChoice;
}

type ConsentFlag = 'granted' | 'denied';

type Tag = (...args: unknown[]) => void;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Tag;
    fbq?: Tag;
  }
}

const STORAGE_KEY = 'loopgate.consent';
const CONSENT_VERSION = 1;
const PIXEL_ID = '1601100971820290';
const PIXEL_SCRIPT = 'https://connect.facebook.net/en_US/fbevents.js';
const ADS_CONVERSION = 'AW-18648562903/ldoACInDhNQdENf5qbxF';
const ADS_VISIT_CONVERSION = 'AW-18648562903/XfdNCOPg5tQdENf5qbxF';

const NONE: ConsentChoice = { analytics: false, ads: false };
const ALL: ConsentChoice = { analytics: true, ads: true };

@Injectable({ providedIn: 'root' })
export class ConsentService {
  private readonly document = inject(DOCUMENT);
  private readonly view = this.document.defaultView;

  private readonly record = signal<ConsentRecord | null>(null);
  private readonly panel = signal(false);
  private pixelBooted = false;

  readonly saved = this.record.asReadonly();
  readonly panelOpen = this.panel.asReadonly();
  readonly decided = computed(() => this.record() !== null);
  readonly choice = computed<ConsentChoice>(() => this.record()?.choice ?? NONE);
  readonly analyticsAllowed = computed(() => this.choice().analytics);
  readonly adsAllowed = computed(() => this.choice().ads);

  restore(): void {
    const stored = this.read();
    if (!stored) return;
    this.record.set(stored);
    this.apply(stored.choice);
  }

  acceptAll(): void {
    this.commit(ALL);
  }

  rejectAll(): void {
    this.commit(NONE);
  }

  save(choice: ConsentChoice): void {
    this.commit({ analytics: choice.analytics, ads: choice.ads });
  }

  openPreferences(): void {
    this.panel.set(true);
  }

  closePreferences(): void {
    this.panel.set(false);
  }

  private commit(choice: ConsentChoice): void {
    const record: ConsentRecord = { version: CONSENT_VERSION, at: new Date().toISOString(), choice };
    this.record.set(record);
    this.panel.set(false);
    this.write(record);
    this.apply(choice);
  }

  gaClientId(): string | null {
    const raw = this.document.cookie ?? '';
    const match = /(?:^|;\s*)_ga=GA\d+\.\d+\.([\d]+\.[\d]+)/.exec(raw);
    return match?.[1] ?? null;
  }

  reportClientVisit(visit: { username: string; reference: string }): void {
    this.gtag('event', 'conversion', {
      send_to: ADS_VISIT_CONVERSION,
      value: 1,
      currency: 'BRL',
      transaction_id: visit.reference,
    });
    this.push({
      event: 'loopgate_client_visit',
      username: visit.username,
      transaction_id: visit.reference,
    });
  }

  readGclid(): string | null {
    const view = this.view;
    if (!view) return null;
    const fromUrl = new URL(view.location.href).searchParams.get('gclid');
    if (fromUrl) return fromUrl;
    const raw = this.document.cookie ?? '';
    const match = /(?:^|;\s*)_gcl_aw=GCL\.\d+\.([^;]+)/.exec(raw);
    return match?.[1] ?? null;
  }

  reportPurchase(purchase: { amountCents: number; reference: string }): void {
    const value = purchase.amountCents / 100;
    this.gtag('event', 'conversion', {
      send_to: ADS_CONVERSION,
      value,
      currency: 'BRL',
      transaction_id: purchase.reference,
    });
    this.view?.fbq?.('track', 'Purchase', {
      value,
      currency: 'BRL',
      content_type: 'product',
    });
    this.push({
      event: 'loopgate_purchase',
      value,
      currency: 'BRL',
      transaction_id: purchase.reference,
    });
  }

  private apply(choice: ConsentChoice): void {
    this.applyGoogle(choice);
    this.applyMeta(choice);
  }

  private applyGoogle(choice: ConsentChoice): void {
    const ads = this.flag(choice.ads);
    const analytics = this.flag(choice.analytics);
    this.gtag('consent', 'update', {
      ad_storage: ads,
      ad_user_data: ads,
      ad_personalization: ads,
      analytics_storage: analytics,
      personalization_storage: ads,
      functionality_storage: 'granted',
      security_storage: 'granted',
    });
    this.gtag('set', 'ads_data_redaction', !choice.ads);
    this.push({ event: 'loopgate_consent', consent_analytics: choice.analytics, consent_ads: choice.ads });
  }

  private applyMeta(choice: ConsentChoice): void {
    const fbq = this.view?.fbq;
    if (!fbq) return;
    if (!choice.ads) {
      fbq('consent', 'revoke');
      return;
    }
    fbq('consent', 'grant');
    this.bootPixel();
  }

  private bootPixel(): void {
    if (this.pixelBooted) return;
    this.pixelBooted = true;
    const script = this.document.createElement('script');
    script.src = PIXEL_SCRIPT;
    script.async = true;
    script.addEventListener('load', () => {
      const ready = this.view?.fbq;
      if (!ready) return;
      ready('consent', 'grant');
      ready('init', PIXEL_ID);
      ready('track', 'PageView');
    });
    this.document.head.appendChild(script);
  }

  private flag(allowed: boolean): ConsentFlag {
    return allowed ? 'granted' : 'denied';
  }

  private gtag(...args: unknown[]): void {
    this.view?.gtag?.(...args);
  }

  private push(payload: Record<string, unknown>): void {
    const view = this.view;
    if (!view) return;
    view.dataLayer = view.dataLayer ?? [];
    view.dataLayer.push(payload);
  }

  private read(): ConsentRecord | null {
    try {
      const raw = this.view?.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return this.parse(JSON.parse(raw) as unknown);
    } catch {
      return null;
    }
  }

  private parse(value: unknown): ConsentRecord | null {
    if (typeof value !== 'object' || value === null) return null;
    const data = value as Record<string, unknown>;
    if (data['version'] !== CONSENT_VERSION) return null;
    const choice = data['choice'];
    if (typeof choice !== 'object' || choice === null) return null;
    const flags = choice as Record<string, unknown>;
    if (typeof flags['analytics'] !== 'boolean' || typeof flags['ads'] !== 'boolean') return null;
    return {
      version: CONSENT_VERSION,
      at: typeof data['at'] === 'string' ? data['at'] : new Date().toISOString(),
      choice: { analytics: flags['analytics'], ads: flags['ads'] },
    };
  }

  private write(record: ConsentRecord): void {
    try {
      this.view?.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
    } catch {
      return;
    }
  }
}
