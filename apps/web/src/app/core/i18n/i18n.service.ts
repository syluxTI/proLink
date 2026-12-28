import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { GeoService } from './geo.service';
import { FxService } from './fx.service';
import { browserLanguages, resolveLocale, type LocaleDecision, type LocaleSource } from './locale-resolver';
import { loadMessages } from './messages';
import { BASE_MESSAGES, type MessageCatalog, type MessageKey } from './messages/pt-BR';
import {
  BASE_LOCALE,
  DEFAULT_LOCALE,
  LOCALES,
  LOCALE_CODES,
  TRANSACTION_CURRENCY,
  isLocaleCode,
  matchLocale,
  type LocaleCode,
  type LocaleDefinition,
} from './locales';

export type TranslationKey = MessageKey | (string & Record<never, never>);

export type MessageParams = Record<string, string | number | null | undefined>;

export type DateStyleName = 'short' | 'medium' | 'long' | 'full';

const STORAGE_KEY = 'loopgate.locale';
const PARAM = /\{(\w+)\}/g;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const REGION_WAIT_MS = 1_200;

@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly document = inject(DOCUMENT);
  private readonly geo = inject(GeoService);
  private readonly fx = inject(FxService);
  private readonly view = this.document.defaultView;

  private readonly catalogs = new Map<LocaleCode, MessageCatalog>([[BASE_LOCALE, BASE_MESSAGES]]);
  private readonly formatters = new Map<string, Intl.DateTimeFormat | Intl.NumberFormat | Intl.RelativeTimeFormat | Intl.ListFormat | Intl.PluralRules>();

  private readonly active = signal<LocaleCode>(BASE_LOCALE);
  private readonly messages = signal<MessageCatalog>(BASE_MESSAGES);
  private readonly origin = signal<LocaleSource>('default');
  private readonly decision = signal<LocaleDecision | null>(null);
  private readonly manual = signal<LocaleCode | null>(this.restoreChoice());

  readonly locale = this.active.asReadonly();
  readonly source = this.origin.asReadonly();
  readonly manualChoice = this.manual.asReadonly();
  readonly definition = computed<LocaleDefinition>(() => LOCALES[this.active()]);
  readonly dir = computed(() => this.definition().dir);
  readonly isRtl = computed(() => this.definition().dir === 'rtl');
  readonly displayCurrency = computed(() => this.definition().displayCurrency);
  readonly convertsCurrency = computed(() => this.displayCurrency() !== TRANSACTION_CURRENCY && this.fx.rateFor(this.displayCurrency()) !== null && this.fx.rateFor(TRANSACTION_CURRENCY) !== null);
  readonly fxStale = computed(() => this.fx.rates()?.stale ?? false);
  readonly available = LOCALE_CODES.map((code) => LOCALES[code]);
  readonly detection = computed(() => {
    const snapshot = this.geo.snapshot();
    return {
      country: snapshot?.country ?? null,
      region: snapshot?.region ?? null,
      city: snapshot?.city ?? null,
      timezone: snapshot?.timezone ?? this.geo.browserTimezone(),
      geoSource: snapshot?.source ?? 'none',
      browserLocales: this.decision()?.browserLocales ?? [],
      countryLocale: this.decision()?.countryLocale ?? null,
      candidates: this.decision()?.candidates ?? [],
    };
  });

  readonly t = (key: TranslationKey, params?: MessageParams): string => {
    const catalog = this.messages();
    const resolved = this.lookup(catalog, key, params);
    return this.interpolate(resolved, params);
  };

  constructor() {
    effect(() => this.applyDocument(this.active(), this.definition()));
  }

  async init(): Promise<void> {
    void this.fx.resolve();
    const stored = this.manual();
    const query = this.queryLocale();
    if (!stored && !query) await this.waitForRegion();

    const snapshot = this.geo.snapshot();
    const decided = resolveLocale({
      stored,
      query,
      browserLanguages: browserLanguages(this.view),
      headerLanguages: snapshot?.languages ?? [],
      country: snapshot?.country ?? null,
    });
    this.decision.set(decided);
    await this.activate(decided.locale, decided.source);
    void this.refineWithRegion();
  }

  async use(code: LocaleCode, remember = true): Promise<void> {
    if (remember) {
      this.manual.set(code);
      this.persistChoice(code);
    }
    await this.activate(code, remember ? 'manual' : this.origin());
  }

  async useAutomatic(): Promise<void> {
    this.manual.set(null);
    this.clearChoice();
    const snapshot = await this.geo.resolve();
    const decided = resolveLocale({
      stored: null,
      query: null,
      browserLanguages: browserLanguages(this.view),
      headerLanguages: snapshot?.languages ?? [],
      country: snapshot?.country ?? null,
    });
    this.decision.set(decided);
    await this.activate(decided.locale, decided.source);
  }

  formatNumber(value: number, options: Intl.NumberFormatOptions = {}): string {
    return this.numberFormat(options).format(value);
  }

  formatCurrency(cents: number, currency?: string): string {
    if (currency) return this.currencyFormat(currency).format(cents / 100);
    if (!this.convertsCurrency()) return this.currencyFormat(TRANSACTION_CURRENCY).format(cents / 100);
    return `\u2248\u00a0${this.currencyFormat(this.displayCurrency()).format(this.toDisplayAmount(cents))}`;
  }

  formatTransactionCurrency(cents: number): string {
    return this.currencyFormat(TRANSACTION_CURRENCY).format(cents / 100);
  }

  formatLocalEstimate(cents: number): string | null {
    if (!this.convertsCurrency()) return null;
    return this.currencyFormat(this.displayCurrency()).format(this.toDisplayAmount(cents));
  }

  toDisplayAmount(cents: number): number {
    if (!this.convertsCurrency()) return cents / 100;
    return this.fx.convert(cents / 100, TRANSACTION_CURRENCY, this.displayCurrency());
  }

  toTransactionCents(displayAmount: number): number {
    if (!Number.isFinite(displayAmount) || displayAmount <= 0) return 0;
    if (!this.convertsCurrency()) return Math.round(displayAmount * 100);
    return Math.round(this.fx.convert(displayAmount, this.displayCurrency(), TRANSACTION_CURRENCY) * 100);
  }

  private currencyFormat(currency: string): Intl.NumberFormat {
    return this.numberFormat({ style: 'currency', currency, currencyDisplay: 'symbol' });
  }

  formatPercent(ratio: number, fractionDigits = 0): string {
    return this.numberFormat({ style: 'percent', maximumFractionDigits: fractionDigits }).format(ratio);
  }

  formatDate(value: Date | string | number | null | undefined, style: DateStyleName = 'medium'): string {
    const date = this.toDate(value);
    if (!date) return '';
    return this.dateFormat({ dateStyle: style }).format(date);
  }

  formatTime(value: Date | string | number | null | undefined, withSeconds = false): string {
    const date = this.toDate(value);
    if (!date) return '';
    return this.dateFormat({
      hour: '2-digit',
      minute: '2-digit',
      ...(withSeconds ? { second: '2-digit' } : {}),
      hourCycle: this.definition().hourCycle,
    }).format(date);
  }

  formatDateTime(value: Date | string | number | null | undefined, style: DateStyleName = 'short'): string {
    const date = this.toDate(value);
    if (!date) return '';
    return this.dateFormat({ dateStyle: style, timeStyle: 'short', hourCycle: this.definition().hourCycle }).format(date);
  }

  formatRelativeTime(value: Date | string | number | null | undefined): string {
    const date = this.toDate(value);
    if (!date) return '';
    const diffMs = date.getTime() - Date.now();
    const units: [Intl.RelativeTimeFormatUnit, number][] = [
      ['year', 31_536_000_000],
      ['month', 2_592_000_000],
      ['week', 604_800_000],
      ['day', 86_400_000],
      ['hour', 3_600_000],
      ['minute', 60_000],
    ];
    for (const [unit, ms] of units) {
      if (Math.abs(diffMs) >= ms) return this.relativeFormat().format(Math.round(diffMs / ms), unit);
    }
    return this.relativeFormat().format(Math.round(diffMs / 1000), 'second');
  }

  formatList(items: readonly string[], type: Intl.ListFormatType = 'conjunction'): string {
    return this.listFormat(type).format([...items]);
  }

  formatBytes(bytes: number): string {
    const megabytes = bytes / (1024 * 1024);
    if (megabytes >= 1) return `${this.formatNumber(megabytes, { maximumFractionDigits: megabytes < 10 ? 1 : 0 })} MB`;
    return `${this.formatNumber(bytes / 1024, { maximumFractionDigits: 0 })} kB`;
  }

  formatSeconds(seconds: number): string {
    return this.formatNumber(seconds, { style: 'unit', unit: 'second', unitDisplay: 'narrow' });
  }

  separators(): { decimal: string; group: string } {
    const parts = this.numberFormat({ minimumFractionDigits: 2 }).formatToParts(12345.6);
    return {
      decimal: parts.find((part) => part.type === 'decimal')?.value ?? '.',
      group: parts.find((part) => part.type === 'group')?.value ?? ',',
    };
  }

  private async activate(code: LocaleCode, source: LocaleSource): Promise<void> {
    const catalog = await this.catalogFor(code);
    this.messages.set(catalog);
    this.active.set(code);
    this.origin.set(source);
  }

  private async catalogFor(code: LocaleCode): Promise<MessageCatalog> {
    const cached = this.catalogs.get(code);
    if (cached) return cached;
    try {
      const loaded = await loadMessages(code);
      this.catalogs.set(code, loaded);
      return loaded;
    } catch {
      return BASE_MESSAGES;
    }
  }

  private async waitForRegion(): Promise<void> {
    if (this.geo.snapshot()) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), REGION_WAIT_MS);
    });
    try {
      await Promise.race([this.geo.resolve(), deadline]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async refineWithRegion(): Promise<void> {
    if (this.manual()) return;
    const snapshot = await this.geo.resolve();
    if (!snapshot || this.manual()) return;
    const decided = resolveLocale({
      stored: null,
      query: this.queryLocale(),
      browserLanguages: browserLanguages(this.view),
      headerLanguages: snapshot.languages,
      country: snapshot.country,
    });
    this.decision.set(decided);
    if (decided.locale !== this.active()) await this.activate(decided.locale, decided.source);
  }

  private lookup(catalog: MessageCatalog, key: TranslationKey, params?: MessageParams): string {
    const count = params?.['count'];
    if (typeof count === 'number') {
      const category = this.pluralRules().select(count);
      const plural = catalog[`${key}.${category}`] ?? catalog[`${key}.other`] ?? BASE_MESSAGES[`${key}.${category}`] ?? BASE_MESSAGES[`${key}.other`];
      if (plural) return plural;
    }
    return catalog[key] ?? BASE_MESSAGES[key] ?? String(key);
  }

  private interpolate(template: string, params?: MessageParams): string {
    if (!params) return template;
    return template.replace(PARAM, (match, name: string) => {
      const value = params[name];
      if (value === null || value === undefined) return match;
      return typeof value === 'number' ? this.formatNumber(value) : value;
    });
  }

  private applyDocument(code: LocaleCode, definition: LocaleDefinition): void {
    const root = this.document.documentElement;
    root.setAttribute('lang', code);
    root.setAttribute('dir', definition.dir);
    root.dataset['locale'] = code;
    this.document.body.classList.toggle('rtl', definition.dir === 'rtl');
  }

  private queryLocale(): string | null {
    try {
      const search = this.view?.location?.search;
      if (!search) return null;
      const params = new URLSearchParams(search);
      return params.get('lang') ?? params.get('hl') ?? null;
    } catch {
      return null;
    }
  }

  private restoreChoice(): LocaleCode | null {
    try {
      const stored = this.view?.localStorage.getItem(STORAGE_KEY);
      if (isLocaleCode(stored)) return stored;
      return matchLocale(stored);
    } catch {
      return null;
    }
  }

  private persistChoice(code: LocaleCode): void {
    try {
      this.view?.localStorage.setItem(STORAGE_KEY, code);
    } catch {
      return;
    }
  }

  private clearChoice(): void {
    try {
      this.view?.localStorage.removeItem(STORAGE_KEY);
    } catch {
      return;
    }
  }

  private toDate(value: Date | string | number | null | undefined): Date | null {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'string' && DATE_ONLY.test(value)) {
      const [year, month, day] = value.split('-').map(Number) as [number, number, number];
      return new Date(year, month - 1, day, 12);
    }
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  private numberFormat(options: Intl.NumberFormatOptions): Intl.NumberFormat {
    return this.cached('number', options, () => new Intl.NumberFormat(this.intlLocales(), options)) as Intl.NumberFormat;
  }

  private dateFormat(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
    const timeZone = this.geo.timezone ?? undefined;
    const resolved: Intl.DateTimeFormatOptions = timeZone ? { ...options, timeZone } : options;
    return this.cached('date', resolved, () => new Intl.DateTimeFormat(this.intlLocales(), resolved)) as Intl.DateTimeFormat;
  }

  private relativeFormat(): Intl.RelativeTimeFormat {
    return this.cached('relative', { numeric: 'auto' }, () =>
      new Intl.RelativeTimeFormat(this.intlLocales(), { numeric: 'auto' }),
    ) as Intl.RelativeTimeFormat;
  }

  private listFormat(type: Intl.ListFormatType): Intl.ListFormat {
    return this.cached('list', { type }, () => new Intl.ListFormat(this.intlLocales(), { type, style: 'long' })) as Intl.ListFormat;
  }

  private pluralRules(): Intl.PluralRules {
    return this.cached('plural', {}, () => new Intl.PluralRules(this.intlLocales())) as Intl.PluralRules;
  }

  private intlLocales(): string[] {
    const code = this.active();
    return code === DEFAULT_LOCALE ? [code] : [code, DEFAULT_LOCALE];
  }

  private cached<T>(kind: string, options: object, factory: () => T): T {
    const key = `${kind}:${this.active()}:${JSON.stringify(options)}`;
    const existing = this.formatters.get(key);
    if (existing) return existing as T;
    const created = factory();
    this.formatters.set(key, created as never);
    return created;
  }
}
