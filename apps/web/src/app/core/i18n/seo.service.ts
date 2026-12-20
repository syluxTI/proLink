import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { I18nService, type MessageParams, type TranslationKey } from './i18n.service';
import { LocalizedRoutes } from './localized-routes';
import { LOCALES, LOCALE_CODES, type LocaleCode } from './locales';

interface SeoDescriptor {
  titleKey: TranslationKey;
  descriptionKey: TranslationKey;
  params?: MessageParams;
  robots?: string;
}

const FALLBACK: SeoDescriptor = { titleKey: 'seo.home.title', descriptionKey: 'seo.home.description' };

@Injectable({ providedIn: 'root' })
export class SeoService {
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly title = inject(Title);
  private readonly i18n = inject(I18nService);
  private readonly urls = inject(LocalizedRoutes);

  private readonly override = signal<SeoDescriptor | null>(null);

  private readonly routeData = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.deepestData()),
      startWith(this.deepestData()),
    ),
    { initialValue: {} as Record<string, unknown> },
  );

  private readonly descriptor = computed<SeoDescriptor>(() => {
    const manual = this.override();
    if (manual) return manual;
    const data = this.routeData();
    const titleKey = typeof data['titleKey'] === 'string' ? (data['titleKey'] as TranslationKey) : null;
    if (!titleKey) return FALLBACK;
    return {
      titleKey,
      descriptionKey: typeof data['descriptionKey'] === 'string' ? (data['descriptionKey'] as TranslationKey) : FALLBACK.descriptionKey,
      robots: typeof data['robots'] === 'string' ? data['robots'] : undefined,
    };
  });

  constructor() {
    effect(() => this.apply(this.descriptor(), this.i18n.locale()));
  }

  setDocument(titleKey: TranslationKey, descriptionKey: TranslationKey, params?: MessageParams, robots?: string): void {
    this.override.set({ titleKey, descriptionKey, params, robots });
  }

  clearDocument(): void {
    this.override.set(null);
  }

  private apply(descriptor: SeoDescriptor, locale: LocaleCode): void {
    const title = this.i18n.t(descriptor.titleKey, descriptor.params);
    const description = this.i18n.t(descriptor.descriptionKey, descriptor.params);
    this.title.setTitle(title);
    this.meta('name', 'description', description);
    this.meta('property', 'og:title', title);
    this.meta('property', 'og:description', description);
    this.meta('property', 'og:type', 'website');
    this.meta('property', 'og:locale', locale.replace('-', '_'));
    this.meta('name', 'twitter:card', 'summary_large_image');
    this.meta('name', 'twitter:title', title);
    this.meta('name', 'twitter:description', description);
    if (descriptor.robots) this.meta('name', 'robots', descriptor.robots);
    this.alternateLocales(locale);
    this.canonical();
    this.hreflang(locale);
  }

  private meta(attribute: 'name' | 'property', key: string, content: string): void {
    const selector = `meta[${attribute}="${key}"]`;
    let tag = this.document.head.querySelector<HTMLMetaElement>(selector);
    if (!tag) {
      tag = this.document.createElement('meta');
      tag.setAttribute(attribute, key);
      this.document.head.appendChild(tag);
    }
    tag.setAttribute('content', content);
  }

  private alternateLocales(active: LocaleCode): void {
    for (const tag of Array.from(this.document.head.querySelectorAll('meta[property="og:locale:alternate"]'))) {
      tag.remove();
    }
    for (const code of LOCALE_CODES) {
      if (code === active) continue;
      const tag = this.document.createElement('meta');
      tag.setAttribute('property', 'og:locale:alternate');
      tag.setAttribute('content', code.replace('-', '_'));
      this.document.head.appendChild(tag);
    }
  }

  private canonical(): void {
    const view = this.document.defaultView;
    if (!view) return;
    const url = new URL(view.location.href);
    url.searchParams.delete('lang');
    url.searchParams.delete('hl');
    this.link('canonical', url.toString(), null);
    this.meta('property', 'og:url', url.toString());
  }

  private hreflang(active: LocaleCode): void {
    const view = this.document.defaultView;
    if (!view) return;
    for (const tag of Array.from(this.document.head.querySelectorAll('link[rel="alternate"][hreflang]'))) {
      tag.remove();
    }
    for (const code of LOCALE_CODES) {
      this.link('alternate', this.localizedHref(code), code);
    }
    this.link('alternate', this.localizedHref(null), 'x-default');
    this.document.documentElement.setAttribute('data-dir', LOCALES[active].dir);
  }

  private localizedHref(code: LocaleCode | null): string {
    const view = this.document.defaultView!;
    const translated = code ? this.urls.urlIn(code) : null;
    const url = new URL(translated ?? view.location.href, view.location.origin);
    url.searchParams.delete('hl');
    if (code && !translated) url.searchParams.set('lang', code);
    else url.searchParams.delete('lang');
    return url.toString();
  }

  private link(rel: string, href: string, hreflang: string | null): void {
    const selector = hreflang ? `link[rel="${rel}"][hreflang="${hreflang}"]` : `link[rel="${rel}"]:not([hreflang])`;
    let tag = this.document.head.querySelector<HTMLLinkElement>(selector);
    if (!tag) {
      tag = this.document.createElement('link');
      tag.setAttribute('rel', rel);
      if (hreflang) tag.setAttribute('hreflang', hreflang);
      this.document.head.appendChild(tag);
    }
    tag.setAttribute('href', href);
  }

  private deepestData(): Record<string, unknown> {
    let route = this.route;
    while (route.firstChild) route = route.firstChild;
    return route.snapshot.data as Record<string, unknown>;
  }
}
