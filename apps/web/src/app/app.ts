import { InsightsService } from './core/insights/insights.service';
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { ActivatedRoute, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith } from 'rxjs';
import { Toasts } from './shared/toast/toast';
import { ThemeSwitch } from './shared/theme-switch/theme-switch';
import { AccentSwitch } from './shared/accent-switch/accent-switch';
import { LocaleSwitch } from './shared/locale-switch/locale-switch';
import { ConsentBanner } from './shared/consent-banner/consent-banner';
import { PullRefresh } from './shared/pull-refresh/pull-refresh';
import { MotionService } from './core/motion/motion';
import { BrandAccent } from './core/ui/brand-accent';
import { SeoService } from './core/i18n/seo.service';
import { LocalizedRoutes } from './core/i18n/localized-routes';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, Toasts, ThemeSwitch, AccentSwitch, LocaleSwitch, ConsentBanner, PullRefresh],
  template: `
    @if (showChrome()) {
      <app-theme-switch />
      @if (compact()) {
        @defer (on idle) {
          <app-accent-switch />
        }
      } @else {
        <app-locale-switch />
      }
    }
    <router-outlet />
    @if (!bare) {
      <app-consent-banner />
      <app-toasts />
      <app-pull-refresh />
    }
  `,
})
export class App {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly document = inject(DOCUMENT);
  private readonly seo = inject(SeoService);
  private readonly urls = inject(LocalizedRoutes);
  readonly compact = inject(MotionService).compact;
  private readonly brand = inject(BrandAccent);

  private readonly navigation = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.deepest()),
      startWith(null),
    ),
    { initialValue: null },
  );

  readonly bare = (this.document.defaultView?.location.pathname ?? '').startsWith('/_render/');

  readonly showChrome = computed(() => !this.bare && this.navigation()?.snapshot.data['chrome'] !== false);

  constructor() {
    inject(InsightsService).start();
    effect(() => {
      this.document.body.classList.toggle('has-theme-switch', this.showChrome());
    });
  }

  private deepest(): ActivatedRoute {
    let route = this.route;
    while (route.firstChild) route = route.firstChild;
    return route;
  }
}
