import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, effect, inject, signal, viewChild } from '@angular/core';
import { animate, stagger } from 'animejs';
import { MotionService } from '../../core/motion/motion';
import { Logo } from '../../shared/brand/logo';
import { Texture } from '../../shared/texture/texture';
import { AuroraScene } from '../../shared/scene/aurora-scene';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { ProvidersResponse, SessionUser } from '../../core/api/api.types';
import { ApiErrorService } from '../../core/api/api-errors';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocalizedRoutes } from '../../core/i18n/localized-routes';
import { AuthService } from '../../core/auth/auth.service';
import { IdentityProvidersService } from '../../core/auth/identity-providers.service';
import { InAppBrowserService } from '../../core/auth/in-app-browser';
import { ToastService } from '../../shared/toast/toast';
import { ThemeService } from '../../core/theme/theme';

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, AuroraScene, Logo, Texture],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  private readonly themeService = inject(ThemeService);
  readonly auroraAccent = computed(() => (this.themeService.resolved() === 'light' ? '#0D0D0C' : '#F0EEE6'));

  private readonly auth = inject(AuthService);
  private readonly identity = inject(IdentityProvidersService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  private readonly motion = inject(MotionService);
  private readonly errors = inject(ApiErrorService);
  private readonly urls = inject(LocalizedRoutes);
  readonly inApp = inject(InAppBrowserService);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  readonly googleHost = viewChild<ElementRef<HTMLDivElement>>('googleHost');
  readonly providers = signal<ProvidersResponse | null>(null);
  readonly loading = signal<'google' | 'dev' | null>(null);
  readonly error = signal<string | null>(null);
  readonly devEmail = signal('');
  readonly devName = signal('');
  readonly linkCopied = signal(false);

  private readonly nonce = this.identity.createNonce();
  private googleRendered = false;

  constructor() {
    effect(() => {
      const clientId = this.providers()?.google?.clientId;
      const host = this.googleHost()?.nativeElement;
      if (!clientId || !host || this.googleRendered || this.inApp.blocked()) return;
      this.googleRendered = true;
      void this.identity
        .renderGoogleButton(host, clientId, this.nonce, (idToken) => void this.finishGoogle(idToken))
        .catch((cause: unknown) => {
          this.googleRendered = false;
          this.error.set(this.errors.message(cause, 'login.error.button'));
        });
    });

    afterNextRender(() => {
      this.enter();
      void this.loadProviders();
    });
  }

  private enter(): void {
    const panel = this.panel()?.nativeElement;
    if (!panel || this.motion.reducedMotion()) return;
    animate(panel, { opacity: [0, 1], translateY: [28, 0], scale: [0.96, 1], duration: 900, ease: 'outExpo' });
    animate(panel.querySelectorAll(':scope > *'), { opacity: [0, 1], translateY: [14, 0], delay: stagger(60, { start: 200 }), duration: 700, ease: 'outCubic' });
  }

  openInBrowser(): void {
    this.inApp.openInDefaultBrowser();
  }

  async copyLink(): Promise<void> {
    const done = await this.inApp.copyLink();
    if (!done) {
      this.error.set(this.t('dashboard.toast.copyError'));
      return;
    }
    this.linkCopied.set(true);
    setTimeout(() => this.linkCopied.set(false), 2400);
  }

  private async loadProviders(): Promise<void> {
    try {
      this.providers.set(await this.auth.loadProviders());
    } catch (cause) {
      this.error.set(this.errors.message(cause, 'login.error.providers'));
    }
  }

  private async finishGoogle(idToken: string): Promise<void> {
    this.loading.set('google');
    this.error.set(null);
    try {
      const user = await this.auth.loginWithGoogle(idToken, this.nonce);
      await this.afterLogin(user);
    } catch (cause) {
      this.error.set(this.errors.message(cause, 'login.error.google'));
    } finally {
      this.loading.set(null);
    }
  }

  async signInWithDev(): Promise<void> {
    const email = this.devEmail().trim();
    if (!email) return;
    this.loading.set('dev');
    this.error.set(null);
    try {
      const user = await this.auth.loginWithDev(email, this.devName().trim() || undefined);
      await this.afterLogin(user);
    } catch (cause) {
      this.error.set(this.errors.message(cause, 'login.error.dev'));
    } finally {
      this.loading.set(null);
    }
  }

  private async afterLogin(user: SessionUser): Promise<void> {
    this.toast.success(user.name ? this.t('login.welcomeNamed', { name: user.name.split(' ')[0] }) : this.t('login.welcome'));
    const next = this.route.snapshot.queryParamMap.get('next');
    const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null;
    await this.router.navigateByUrl(user.hasProfile ? (safeNext ?? this.urls.dashboard()) : this.urls.onboarding());
  }
}
