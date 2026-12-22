import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith } from 'rxjs';
import { NavigationEnd } from '@angular/router';
import { ReferralsService } from '../../core/api/referrals.service';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocalizedRoutes } from '../../core/i18n/localized-routes';
import { ProfileViewIntent } from '../../core/ui/profile-view.intent';
import { Logo } from '../brand/logo';
import { NotificationBell } from '../notification-bell/notification-bell';

@Component({
  selector: 'app-top-nav',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Logo, NotificationBell],
  template: `
    <header class="nav">
      <div class="container shell">
        <div class="pill" [class.compact]="onDashboard()">
          <a routerLink="/" class="brand" [attr.aria-label]="i18n.t('nav.brandHome')">
            <app-logo />
          </a>
          <nav class="actions">
            <ng-content />
            @if (!onPlans()) {
              <a [routerLink]="urls.plans()" class="btn btn-ghost btn-sm nav-plans">{{ i18n.t('nav.plans') }}</a>
            }
            @if (auth.isAuthenticated()) {
              @if (hasCredit()) {
                <button
                  type="button"
                  class="credit-pill"
                  [class.ready]="ready()"
                  [attr.aria-label]="i18n.t('nav.creditAria', { amount: creditLabel() })"
                  (click)="openCredit()"
                >
                  <span class="credit-mark" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none">
                      <path d="M4 9.2v5.6a1 1 0 0 0 1 1h2.6l6.1 3.8a1 1 0 0 0 1.5-.85V4.25a1 1 0 0 0-1.5-.86L7.6 7.2H5a1 1 0 0 0-1 1z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" />
                      <path d="M18.4 8.4a5 5 0 0 1 0 7.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
                    </svg>
                  </span>
                  <span class="credit-value">{{ creditLabel() }}</span>
                </button>
              }
              @if (isAdmin() && !onAdmin()) {
                <a [routerLink]="urls.admin()" class="btn btn-ghost btn-sm">{{ i18n.t('nav.admin') }}</a>
              }
              @if (!onDashboard()) {
                <a [routerLink]="urls.dashboard()" class="btn btn-primary btn-sm">{{ i18n.t('nav.dashboard') }}</a>
              }
              <button type="button" class="btn btn-ghost btn-sm nav-logout" (click)="auth.logout()">{{ i18n.t('nav.logout') }}</button>
            } @else {
              <a [routerLink]="urls.login()" class="btn btn-primary btn-sm">{{ i18n.t('nav.login') }}</a>
            }
          </nav>
        </div>
        @if (auth.isAuthenticated()) {
          <app-notification-bell class="bell-slot" />
        }
      </div>
    </header>
  `,
  styles: `
    .nav {
      position: sticky;
      top: 0;
      z-index: 50;
      padding-block: 14px;
    }
    .shell {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .bell-slot {
      flex: none;
    }
    .pill {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 7px 7px 7px 20px;
      border-radius: 999px;
      background: rgba(var(--bg-rgb), 0.5);
      backdrop-filter: blur(26px) saturate(180%);
      -webkit-backdrop-filter: blur(26px) saturate(180%);
      box-shadow: var(--edge-soft), inset 0 1px 0 var(--film-edge), 0 8px 20px rgba(var(--shadow-rgb), var(--shadow-a-05, 0.5));
      
    }
    .brand app-logo {
      --logo-height: 16px;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      transition: opacity 0.4s var(--ease);
    }
    .brand:hover {
      opacity: 0.72;
    }
    .actions {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .credit-pill {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      height: 34px;
      padding-inline: 13px;
      border-radius: 999px;
      cursor: pointer;
      color: var(--text-2);
      background: rgba(var(--fg-rgb), 0.06);
      box-shadow: var(--edge-soft);
      transition: color 0.35s var(--ease), background 0.35s var(--ease), border-color 0.35s var(--ease), transform 0.45s var(--ease);
    }
    .credit-pill:hover {
      transform: translateY(-1px);
      box-shadow: 0 0 0 1px rgba(var(--fg-rgb), 0.3), var(--edge-soft);
    }
    .credit-pill.ready {
      color: #ff9f0a;
      background: rgba(255, 159, 10, 0.14);
      box-shadow: 0 0 0 1px rgba(255, 159, 10, 0.34), var(--edge-soft);
    }
    .credit-mark {
      display: grid;
      place-items: center;
      width: 15px;
      height: 15px;
    }
    .credit-mark svg {
      width: 15px;
      height: 15px;
    }
    .credit-value {
      font-family: var(--font-mark);
      font-size: 11.5px;
      font-weight: 500;
      letter-spacing: 0.02em;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    @media (max-width: 900px) {
      .nav {
        padding-block: 10px;
      }
      .pill {
        padding: 6px 6px 6px 14px;
        min-width: 0;
      }
      .brand app-logo {
        --logo-height: 14px;
      }
      .actions {
        gap: 4px;
        min-width: 0;
      }
      .actions .btn {
        height: 32px;
        padding-inline: 12px;
        font-size: 12px;
      }
      .credit-pill {
        height: 32px;
        padding-inline: 10px;
        gap: 5px;
      }
      .credit-value {
        font-size: 11px;
      }
      .shell {
        gap: 7px;
      }
      .pill.compact .nav-plans,
      .pill.compact .nav-logout {
        display: none;
      }
    }
  `,
})
export class TopNav {
  readonly auth = inject(AuthService);
  readonly i18n = inject(I18nService);
  readonly urls = inject(LocalizedRoutes);
  private readonly referrals = inject(ReferralsService);
  private readonly profileView = inject(ProfileViewIntent);
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );
  readonly onDashboard = computed(() => this.url().startsWith('/app'));
  readonly onPlans = computed(() => this.url().startsWith('/planos'));
  readonly onAdmin = computed(() => this.url().startsWith(this.urls.admin()));
  readonly isAdmin = computed(() => this.auth.user()?.role === 'ADMIN');

  readonly creditCents = this.referrals.creditCents;
  readonly hasCredit = computed(() => this.creditCents() > 0);
  readonly ready = computed(() => this.creditCents() >= this.referrals.minimumCents());
  readonly creditLabel = computed(() => this.i18n.formatCurrency(this.creditCents()));

  constructor() {
    effect(() => {
      if (this.auth.isAuthenticated()) this.referrals.ensureOverview();
      else this.referrals.reset();
    });
  }

  openCredit(): void {
    this.profileView.request();
    void this.router.navigateByUrl(this.urls.dashboard());
  }
}
