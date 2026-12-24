import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith } from 'rxjs';
import { I18nService } from './i18n.service';
import { pathFor, type RouteKey } from './routes';
import type { LocaleCode } from './locales';

interface RouteMatch {
  key: RouteKey | null;
  base: string | null;
}

@Injectable({ providedIn: 'root' })
export class LocalizedRoutes {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly document = inject(DOCUMENT);
  private readonly i18n = inject(I18nService);

  private readonly match = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.readMatch()),
      startWith(this.readMatch()),
    ),
    { initialValue: this.readMatch() as RouteMatch },
  );

  readonly login = computed(() => this.path('login'));
  readonly plans = computed(() => this.path('plans'));
  readonly privacy = computed(() => this.path('privacy'));
  readonly terms = computed(() => this.path('terms'));
  readonly dashboard = computed(() => this.path('dashboard'));
  readonly billing = computed(() => this.path('billing'));
  readonly onboarding = computed(() => this.path('onboarding'));
  readonly campaigns = computed(() => this.path('campaigns'));
  readonly admin = computed(() => this.path('admin'));

  constructor() {
    effect(() => {
      const locale = this.i18n.locale();
      const current = this.match();
      if (!current.key || !current.base) return;
      const target = this.pathIn(current.key, locale);
      if (`/${current.base}` === target) return;
      untracked(() => void this.router.navigateByUrl(this.rewrite(current.base!, target), { replaceUrl: true }));
    });
  }

  path(key: RouteKey, ...params: string[]): string {
    return pathFor(key, this.i18n.locale(), ...params);
  }

  pathIn(key: RouteKey, locale: LocaleCode, ...params: string[]): string {
    return pathFor(key, locale, ...params);
  }

  absolute(key: RouteKey, ...params: string[]): string {
    return `${this.origin()}${this.path(key, ...params)}`;
  }

  urlIn(locale: LocaleCode): string | null {
    const current = this.match();
    if (!current.key || !current.base) return null;
    return this.rewrite(current.base, this.pathIn(current.key, locale));
  }

  private origin(): string {
    return this.document.defaultView?.location.origin ?? '';
  }

  private rewrite(base: string, target: string): string {
    const tree = this.router.parseUrl(this.router.url);
    const segments = tree.root.children['primary']?.segments.map((segment) => segment.path) ?? [];
    const rest = segments.slice(base.split('/').length);
    const query = this.queryOf(tree.queryParams);
    const fragment = tree.fragment ? `#${tree.fragment}` : '';
    return `${[target, ...rest].join('/')}${query}${fragment}`;
  }

  private queryOf(params: Record<string, unknown>): string {
    const entries = Object.entries(params).filter(([, value]) => value !== null && value !== undefined);
    if (entries.length === 0) return '';
    const search = new URLSearchParams();
    for (const [key, value] of entries) {
      for (const item of Array.isArray(value) ? value : [value]) search.append(key, String(item));
    }
    return `?${search.toString()}`;
  }

  private readMatch(): RouteMatch {
    let route = this.route;
    while (route.firstChild) route = route.firstChild;
    const data = route.snapshot.data as Record<string, unknown>;
    return {
      key: typeof data['routeKey'] === 'string' ? (data['routeKey'] as RouteKey) : null,
      base: typeof data['routeBase'] === 'string' ? data['routeBase'] : null,
    };
  }
}
