import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ReferralsService } from '../../core/api/referrals.service';
import type { ReferralTrack } from '../../core/api/referrals.types';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocalizedRoutes } from '../../core/i18n/localized-routes';
import { ThemeService } from '../../core/theme/theme';
import { DEFAULT_TRIAL_DAYS } from '../../core/api/billing.types';
import { Logo } from '../../shared/brand/logo';
import { Texture } from '../../shared/texture/texture';
import { AuroraScene } from '../../shared/scene/aurora-scene';
import { MagneticDirective } from '../../shared/motion/magnetic.directive';

@Component({
  selector: 'app-invite',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Texture, AuroraScene, Logo, MagneticDirective],
  template: `
    <main class="page">
      <app-texture />
      @defer (on idle) {
        <app-aurora-scene [accent]="auroraAccent()" [intensity]="0.5" />
      }
      <section class="panel liquid-glass">
        <app-logo class="logo" [height]="24" />
        @if (state() === 'loading') {
          <div class="loading" [attr.aria-busy]="true" [attr.aria-label]="t('common.loading')"><span class="spinner"></span></div>
        } @else if (state() === 'invalid') {
          <h1>{{ t('invite.invalid.title') }}</h1>
          <p class="muted">{{ t('invite.invalid.text') }}</p>
          <a routerLink="/" class="btn btn-primary">{{ t('common.home') }}</a>
        } @else {
          <p class="eyebrow">{{ t('invite.eyebrow') }}</p>
          <h1>
            @if (hostName(); as host) {
              {{ t('invite.titleNamed', { name: host }) }}
            } @else {
              {{ t('invite.title') }}
            }
          </h1>
          <p class="muted">{{ t('invite.text', { days: trialDays }) }}</p>
          <ul class="perks">
            <li>{{ t('invite.perk1') }}</li>
            <li>{{ t('invite.perk2') }}</li>
            <li>{{ t('invite.perk3') }}</li>
          </ul>
          <a [routerLink]="urls.login()" class="btn btn-primary" appMagnetic [magneticStrength]="0.16">{{ t('invite.cta') }}</a>
          <a [routerLink]="urls.plans()" class="btn btn-ghost btn-sm">{{ t('nav.plans') }}</a>
        }
      </section>
    </main>
  `,
  styles: `
    .page {
      position: relative;
      min-height: 100svh;
      display: grid;
      place-items: center;
      padding: 28px 18px;
    }
    .panel {
      position: relative;
      z-index: 1;
      width: min(100%, 460px);
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 14px;
      padding: 32px 30px 30px;
      border-radius: 30px;
    }
    .logo {
      margin-bottom: 4px;
    }
    .eyebrow {
      font-family: var(--font-mark);
      font-size: 9.5px;
      font-weight: 500;
      color: var(--text-3);
      text-transform: uppercase;
      letter-spacing: 0.24em;
    }
    h1 {
      font-size: clamp(27px, 4.6vw, 36px);
      font-weight: 300;
      letter-spacing: -0.04em;
      line-height: 1.08;
    }
    .perks {
      display: flex;
      flex-direction: column;
      gap: 8px;
      width: 100%;
      margin: 2px 0 6px;
      list-style: none;
      font-size: 13.5px;
      color: var(--text-2);
    }
    .perks li {
      position: relative;
      padding-left: 20px;
    }
    .perks li::before {
      content: '';
      position: absolute;
      left: 2px;
      top: 7px;
      width: 7px;
      height: 7px;
      border-radius: 999px;
      background: var(--text);
      opacity: 0.55;
    }
    .btn-primary {
      width: 100%;
    }
    .loading {
      display: grid;
      place-items: center;
      width: 100%;
      min-height: 120px;
    }
  `,
})
export class Invite {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly referrals = inject(ReferralsService);
  private readonly auth = inject(AuthService);
  private readonly themeService = inject(ThemeService);
  readonly i18n = inject(I18nService);
  readonly urls = inject(LocalizedRoutes);
  readonly t = this.i18n.t;
  readonly trialDays = DEFAULT_TRIAL_DAYS;

  readonly auroraAccent = computed(() => (this.themeService.resolved() === 'light' ? '#0D0D0C' : '#F0EEE6'));

  readonly state = signal<'loading' | 'ready' | 'invalid'>('loading');
  private readonly tracked = signal<ReferralTrack | null>(null);
  readonly hostName = computed(() => this.tracked()?.hostName ?? null);

  constructor() {
    void this.start();
  }

  private async start(): Promise<void> {
    const code = this.route.snapshot.paramMap.get('code')?.trim() ?? '';
    if (!code) {
      await this.router.navigateByUrl('/');
      return;
    }
    try {
      const result = await this.referrals.track(code);
      if (!result.valid) {
        this.state.set('invalid');
        return;
      }
      this.referrals.remember(code);
      this.tracked.set(result);
      this.state.set('ready');
      if (this.auth.isAuthenticated()) await this.router.navigateByUrl(this.urls.dashboard());
    } catch {
      this.referrals.remember(code);
      this.state.set('ready');
    }
  }
}
