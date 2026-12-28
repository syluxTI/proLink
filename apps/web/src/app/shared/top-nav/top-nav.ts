import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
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
import { DashboardShellIntent } from '../../core/ui/dashboard-shell.intent';
import { SettingsSheet } from '../settings-sheet/settings-sheet';

@Component({
  selector: 'app-top-nav',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Logo, NotificationBell, SettingsSheet],
  template: `
    <header class="nav">
      <div class="container shell">
        <div class="pill" [class.compact]="onDashboard()">
          <a routerLink="/" class="brand" [attr.aria-label]="i18n.t('nav.brandHome')">
            <app-logo />
          </a>
          <nav class="actions">
            <ng-content />
            @if (auth.isAuthenticated()) {
              @if (!onBilling()) {
                <a [routerLink]="urls.billing()" class="btn btn-ghost btn-sm nav-plans">{{ i18n.t('nav.subscription') }}</a>
              }
            } @else if (!onPlans()) {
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
        <div class="tools">
        @if (auth.isAuthenticated()) {
          <app-notification-bell class="bell-slot" />
        }
        @if (shell.available()) {
          <button
            type="button"
            class="profile-btn"
            [class.on]="shell.profileView()"
            [attr.aria-pressed]="shell.profileView()"
            [attr.aria-label]="shell.profileView() ? i18n.t('dashboard.backToPanel') : i18n.t('dashboard.enterProfile')"
            (click)="shell.toggleProfile()"
          >
            @if (shell.profileView()) {
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5a2 2 0 012-2h5v8H4V5zm9-2h5a2 2 0 012 2v4h-7V3zM4 13h7v8H6a2 2 0 01-2-2v-6zm9-2h7v8a2 2 0 01-2 2h-5V11z" fill="currentColor" /></svg>
            } @else {
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12a4.5 4.5 0 100-9 4.5 4.5 0 000 9zm0 2c-4.4 0-8 2.5-8 5.5V21h16v-1.5c0-3-3.6-5.5-8-5.5z" fill="currentColor" /></svg>
            }
          </button>
        }
        <button
          type="button"
          class="settings-btn"
          [attr.aria-label]="i18n.t('settings.open')"
          [attr.aria-expanded]="settingsOpen()"
          (click)="settingsOpen.set(true)"
        >
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z" stroke="currentColor" stroke-width="1.7" />
            <path
              d="M19.4 13.5a1.5 1.5 0 0 0 .3 1.65l.06.06a1.8 1.8 0 1 1-2.55 2.55l-.06-.06a1.5 1.5 0 0 0-1.65-.3 1.5 1.5 0 0 0-.9 1.37v.17a1.8 1.8 0 1 1-3.6 0v-.09a1.5 1.5 0 0 0-.98-1.37 1.5 1.5 0 0 0-1.65.3l-.06.06a1.8 1.8 0 1 1-2.55-2.55l.06-.06a1.5 1.5 0 0 0 .3-1.65 1.5 1.5 0 0 0-1.37-.9h-.17a1.8 1.8 0 1 1 0-3.6h.09a1.5 1.5 0 0 0 1.37-.98 1.5 1.5 0 0 0-.3-1.65l-.06-.06a1.8 1.8 0 1 1 2.55-2.55l.06.06a1.5 1.5 0 0 0 1.65.3h.07a1.5 1.5 0 0 0 .9-1.37v-.17a1.8 1.8 0 1 1 3.6 0v.09a1.5 1.5 0 0 0 .9 1.37 1.5 1.5 0 0 0 1.65-.3l.06-.06a1.8 1.8 0 1 1 2.55 2.55l-.06.06a1.5 1.5 0 0 0-.3 1.65v.07a1.5 1.5 0 0 0 1.37.9h.17a1.8 1.8 0 1 1 0 3.6h-.09a1.5 1.5 0 0 0-1.37.9z"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
        </div>
      </div>
    </header>

    @if (settingsOpen()) {
      <app-settings-sheet (close)="settingsOpen.set(false)" />
    }
  `,
  styles: `
    .nav {
      position: sticky;
      top: 0;
      z-index: 50;
      padding-block: calc(14px + var(--safe-top, 0px)) 14px;
    }
    .shell {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .bell-slot {
      flex: none;
    }
    .tools {
      position: fixed;
      top: calc(17px + var(--safe-top, 0px));
      inset-inline-end: clamp(14px, 2.4vw, 26px);
      z-index: 60;
      display: flex;
      align-items: center;
      gap: 10px;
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
    .settings-btn,
    .profile-btn {
      display: none;
    }
    @media (max-width: 900px) {
      .pill {
        display: none;
      }
      .nav {
        padding-block: calc(10px + var(--safe-top, 0px)) 10px;
        pointer-events: none;
      }
      .shell {
        gap: 8px;
        justify-content: flex-end;
        min-height: 38px;
        pointer-events: none;
      }
      .tools {
        top: calc(10px + var(--safe-top, 0px));
        inset-inline-end: 16px;
        gap: 8px;
        pointer-events: auto;
      }
      .shell > * {
        pointer-events: auto;
      }
      .profile-btn {
        display: grid;
        place-items: center;
        flex: 0 0 auto;
        width: 38px;
        height: 38px;
        padding: 0;
        border: 1px solid var(--line);
        border-radius: 999px;
        background: rgba(var(--bg-rgb), 0.55);
        backdrop-filter: blur(26px) saturate(180%);
        -webkit-backdrop-filter: blur(26px) saturate(180%);
        box-shadow: var(--edge-soft), 0 8px 20px rgba(var(--shadow-rgb), var(--shadow-a-05, 0.5));
        color: inherit;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }
      .profile-btn svg {
        width: 19px;
        height: 19px;
      }
      .profile-btn.on {
        border-color: transparent;
        background: var(--text);
        color: var(--accent-contrast);
      }
      .profile-btn:active {
        transform: scale(0.94);
      }
      .settings-btn {
        display: grid;
        place-items: center;
        flex: 0 0 auto;
        width: 38px;
        height: 38px;
        padding: 0;
        border: 1px solid var(--line);
        border-radius: 999px;
        background: rgba(var(--bg-rgb), 0.55);
        backdrop-filter: blur(26px) saturate(180%);
        -webkit-backdrop-filter: blur(26px) saturate(180%);
        box-shadow: var(--edge-soft), 0 8px 20px rgba(var(--shadow-rgb), var(--shadow-a-05, 0.5));
        color: inherit;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }
      .settings-btn svg {
        width: 19px;
        height: 19px;
      }
      .settings-btn:active {
        transform: scale(0.94);
      }
    }
  `,
})
export class TopNav {
  readonly settingsOpen = signal(false);
  readonly shell = inject(DashboardShellIntent);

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
  readonly onPlans = computed(() => this.url().startsWith(this.urls.plans()));
  readonly onBilling = computed(() => this.url().startsWith(this.urls.billing()));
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
