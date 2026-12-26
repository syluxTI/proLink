import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiErrorService } from '../../core/api/api-errors';
import type { SessionUser } from '../../core/api/api.types';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocalizedRoutes } from '../../core/i18n/localized-routes';
import { Logo } from '../../shared/brand/logo';
import { Texture } from '../../shared/texture/texture';
import { ToastService } from '../../shared/toast/toast';

@Component({
  selector: 'app-dev-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, Logo, Texture],
  template: `
    <main class="page">
      <app-texture />
      <a routerLink="/" class="back btn btn-glass btn-sm">‹ {{ t('common.back') }}</a>

      <section class="glass panel">
        <app-logo class="logo" [height]="26" />
        <p class="eyebrow">{{ t('login.dev.title') }}</p>
        <h1>{{ t('login.dev.email') }}</h1>
        <p class="muted">{{ hint }}</p>

        @if (currentEmail(); as signed) {
          <p class="notice">{{ signed }}</p>
        }

        <form class="form" (ngSubmit)="submit()">
          <div class="field">
            <label for="dev1109-email">{{ t('login.dev.email') }}</label>
            <input
              id="dev1109-email"
              type="text"
              inputmode="email"
              name="email"
              autocapitalize="none"
              autocorrect="off"
              spellcheck="false"
              autocomplete="off"
              [ngModel]="email()"
              (ngModelChange)="email.set($event)"
              [placeholder]="t('placeholder.email')"
            />
          </div>
          <div class="field">
            <label for="dev1109-name">{{ t('login.dev.name') }}</label>
            <input
              id="dev1109-name"
              type="text"
              name="name"
              autocomplete="off"
              [ngModel]="name()"
              (ngModelChange)="name.set($event)"
              [placeholder]="t('login.dev.namePlaceholder')"
            />
          </div>
          <button type="submit" class="btn btn-primary" [disabled]="busy() || !email().trim()">
            {{ busy() ? t('login.dev.submitting') : t('login.dev.submit') }}
          </button>
        </form>

        @if (auth.isAuthenticated()) {
          <button type="button" class="btn btn-ghost btn-sm" (click)="auth.logout()">{{ t('nav.logout') }}</button>
        }

        @if (error(); as message) {
          <p class="error" role="alert">{{ message }}</p>
        }
      </section>
    </main>
  `,
  styles: `
    .page {
      position: relative;
      isolation: isolate;
      min-height: 100dvh;
      display: grid;
      place-items: center;
      padding: 24px 16px;
      background: var(--bg);
    }
    .back {
      position: absolute;
      top: 20px;
      inset-inline-end: 20px;
      z-index: 2;
    }
    .panel {
      position: relative;
      z-index: 1;
      width: min(440px, 100%);
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 12px;
      padding: 36px 34px 30px;
      border-radius: 30px;
    }
    .logo {
      margin-bottom: 10px;
    }
    .eyebrow::before {
      background: var(--warn, #ff9f0a);
    }
    h1 {
      font-size: clamp(26px, 4vw, 34px);
      font-weight: 200;
      letter-spacing: -0.04em;
    }
    .muted {
      font-size: 13.5px;
      line-height: 1.66;
      max-width: 36ch;
    }
    .form {
      width: 100%;
      margin-top: 8px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      text-align: start;
    }
    .notice,
    .error {
      width: 100%;
      padding: 13px 16px;
      border-radius: var(--radius-s);
      font-size: 13px;
      line-height: 1.6;
    }
    .notice {
      background: var(--glass-6);
      box-shadow: var(--edge-soft);
      color: var(--text-2);
    }
    .error {
      background: rgba(232, 80, 58, 0.1);
      box-shadow: var(--edge-soft);
      color: var(--hot);
    }
  `,
})
export class DevLogin {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  private readonly errors = inject(ApiErrorService);
  private readonly urls = inject(LocalizedRoutes);
  readonly t = inject(I18nService).t;

  readonly hint = 'Qualquer identificador é aceito, com ou sem domínio real. Disponível somente com DEV_AUTH_ENABLED.';
  readonly email = signal('');
  readonly name = signal('');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly currentEmail = computed(() => this.auth.user()?.email ?? null);

  async submit(): Promise<void> {
    const email = this.email().trim();
    if (!email || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const user = await this.auth.loginWithDev(email, this.name().trim() || undefined);
      await this.afterLogin(user);
    } catch (cause) {
      this.error.set(this.errors.message(cause, 'login.error.dev'));
    } finally {
      this.busy.set(false);
    }
  }

  private async afterLogin(user: SessionUser): Promise<void> {
    this.toast.success(user.name ? this.t('login.welcomeNamed', { name: user.name.split(' ')[0] }) : this.t('login.welcome'));
    const next = this.route.snapshot.queryParamMap.get('next');
    const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null;
    await this.router.navigateByUrl(user.hasProfile ? (safeNext ?? this.urls.dashboard()) : this.urls.onboarding());
  }
}
