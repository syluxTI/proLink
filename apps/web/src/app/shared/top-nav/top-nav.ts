import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith } from 'rxjs';
import { NavigationEnd } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { Logo } from '../brand/logo';

@Component({
  selector: 'app-top-nav',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Logo],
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
              <a routerLink="/planos" class="btn btn-ghost btn-sm nav-plans">{{ i18n.t('nav.plans') }}</a>
            }
            @if (auth.isAuthenticated()) {
              @if (!onDashboard()) {
                <a routerLink="/app" class="btn btn-primary btn-sm">{{ i18n.t('nav.dashboard') }}</a>
              }
              <button type="button" class="btn btn-ghost btn-sm nav-logout" (click)="auth.logout()">{{ i18n.t('nav.logout') }}</button>
            } @else {
              <a routerLink="/entrar" class="btn btn-primary btn-sm">{{ i18n.t('nav.login') }}</a>
            }
          </nav>
        </div>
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
      border: 1px solid var(--line);
      box-shadow: inset 0 1px 0 var(--film-edge), 0 20px 60px rgba(var(--shadow-rgb), var(--shadow-a-05, 0.5));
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
}
