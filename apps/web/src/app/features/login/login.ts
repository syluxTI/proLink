import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { animate, stagger } from 'animejs';
import { MotionService } from '../../core/motion/motion';
import { MagneticDirective } from '../../shared/motion/magnetic.directive';
import { Logo } from '../../shared/brand/logo';
import { Texture } from '../../shared/texture/texture';
import { AuroraScene } from '../../shared/scene/aurora-scene';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { siApple } from 'simple-icons';
import { errorMessage, type ProvidersResponse, type SessionUser } from '../../core/api/api.types';
import { AuthService } from '../../core/auth/auth.service';
import { IdentityProvidersService } from '../../core/auth/identity-providers.service';
import { ToastService } from '../../shared/toast/toast';

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, AuroraScene, MagneticDirective, Logo, Texture],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly identity = inject(IdentityProvidersService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  private readonly motion = inject(MotionService);

  readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  readonly googleHost = viewChild<ElementRef<HTMLDivElement>>('googleHost');
  readonly providers = signal<ProvidersResponse | null>(null);
  readonly loading = signal<'google' | 'apple' | 'dev' | null>(null);
  readonly error = signal<string | null>(null);
  readonly devEmail = signal('');
  readonly devName = signal('');
  readonly applePath = siApple.path;

  private readonly nonce = this.identity.createNonce();

  constructor() {
    afterNextRender(() => {
      this.enter();
      void this.init();
    });
  }

  private enter(): void {
    const panel = this.panel()?.nativeElement;
    if (!panel || this.motion.reducedMotion()) return;
    animate(panel, { opacity: [0, 1], translateY: [28, 0], scale: [0.96, 1], duration: 900, ease: 'outExpo' });
    animate(panel.querySelectorAll(':scope > *'), { opacity: [0, 1], translateY: [14, 0], delay: stagger(60, { start: 200 }), duration: 700, ease: 'outCubic' });
  }

  private async init(): Promise<void> {
    try {
      const providers = await this.auth.loadProviders();
      this.providers.set(providers);
      const host = this.googleHost()?.nativeElement;
      if (providers.google && host) {
        await this.identity.renderGoogleButton(host, providers.google.clientId, this.nonce, (idToken) => void this.finishGoogle(idToken));
      }
    } catch (error) {
      this.error.set(errorMessage(error, 'Não foi possível carregar as opções de login.'));
    }
  }

  private async finishGoogle(idToken: string): Promise<void> {
    this.loading.set('google');
    this.error.set(null);
    try {
      const user = await this.auth.loginWithGoogle(idToken, this.nonce);
      await this.afterLogin(user);
    } catch (error) {
      this.error.set(errorMessage(error, 'Não foi possível entrar com o Google.'));
    } finally {
      this.loading.set(null);
    }
  }

  async signInWithApple(): Promise<void> {
    const clientId = this.providers()?.apple?.clientId;
    if (!clientId) return;
    this.loading.set('apple');
    this.error.set(null);
    try {
      const response = await this.identity.signInWithApple(clientId, this.nonce);
      const user = await this.auth.loginWithApple(response.authorization.id_token, this.nonce, response.user?.name);
      await this.afterLogin(user);
    } catch (error) {
      const code = (error as { error?: string } | undefined)?.error;
      if (code !== 'popup_closed_by_user' && code !== 'user_cancelled_authorize') {
        this.error.set(errorMessage(error, 'Não foi possível entrar com a Apple.'));
      }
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
    } catch (error) {
      this.error.set(errorMessage(error, 'Login de desenvolvimento falhou.'));
    } finally {
      this.loading.set(null);
    }
  }

  private async afterLogin(user: SessionUser): Promise<void> {
    this.toast.success(user.name ? `Olá, ${user.name.split(' ')[0]}!` : 'Bem-vindo!');
    const next = this.route.snapshot.queryParamMap.get('next');
    const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : null;
    await this.router.navigateByUrl(user.hasProfile ? (safeNext ?? '/app') : '/app/comecar');
  }
}
