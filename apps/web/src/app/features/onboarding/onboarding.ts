import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiErrorService } from '../../core/api/api-errors';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocalizedRoutes } from '../../core/i18n/localized-routes';
import { RichText } from '../../shared/rich-text/rich-text';
import { ProfileService } from '../../core/api/profile.service';
import { AuthService } from '../../core/auth/auth.service';
import { BioScreen } from '../../shared/bio-screen/bio-screen';
import { DeviceFrame } from '../../shared/device-frame/device-frame';
import { ToastService } from '../../shared/toast/toast';
import { Texture } from '../../shared/texture/texture';
import { AuroraScene } from '../../shared/scene/aurora-scene';
import { TiltDirective } from '../../shared/motion/tilt.directive';
import { RevealDirective } from '../../shared/motion/reveal.directive';
import { MagneticDirective } from '../../shared/motion/magnetic.directive';
import { ThemeService } from '../../core/theme/theme';

const USERNAME_PATTERN = /^[a-z0-9](?:[a-z0-9._-]{1,28}[a-z0-9])$/;

const SUGESTOES = ['marina.arq', 'drrafael', 'joaoalbino', 'ana.fotografia', 'studio.nove'];

@Component({
  selector: 'app-onboarding',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, DeviceFrame, BioScreen, AuroraScene, Texture, TiltDirective, RevealDirective, MagneticDirective, RichText],
  templateUrl: './onboarding.html',
  styleUrl: './onboarding.scss',
})
export class Onboarding {
  private readonly themeService = inject(ThemeService);
  readonly auroraAccent = computed(() => (this.themeService.resolved() === 'light' ? '#0D0D0C' : '#F0EEE6'));

  private readonly auth = inject(AuthService);
  private readonly profiles = inject(ProfileService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly errors = inject(ApiErrorService);
  readonly i18n = inject(I18nService);
  private readonly urls = inject(LocalizedRoutes);
  readonly t = this.i18n.t;

  readonly username = signal(suggestUsername(this.auth.user()?.email ?? ''));
  readonly displayName = signal(this.auth.user()?.name ?? '');
  readonly headline = signal('');
  readonly availability = signal<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  readonly availabilityMessage = signal('');
  readonly submitting = signal(false);
  readonly error = signal<string | null>(null);

  readonly normalized = computed(() => this.username().trim().toLowerCase());
  readonly valid = computed(() => USERNAME_PATTERN.test(this.normalized()) && this.displayName().trim().length > 0);
  readonly origin = typeof location !== 'undefined' ? location.host : 'loopgate';
  readonly placeholder = computed(() => SUGESTOES[this.sugestao() % SUGESTOES.length]);
  readonly fullUrl = computed(() => `${this.origin}/${this.normalized() || this.placeholder()}`);
  private readonly sugestao = signal(Math.floor(Math.random() * 1000));

  readonly preview = computed(() => ({
    username: this.normalized() || 'voce',
    displayName: this.displayName().trim(),
    headline: this.headline().trim() || null,
    bio: null,
    avatarUrl: this.auth.user()?.avatarUrl ?? null,
    theme: 'SYSTEM' as const,
    accentColor: '#0066FF',
    links: [],
  }));

  private checkTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    if (this.auth.user()?.hasProfile) {
      void this.router.navigateByUrl(this.urls.dashboard());
    }
    effect(() => {
      const value = this.normalized();
      untracked(() => this.scheduleCheck(value));
    });
  }

  private scheduleCheck(value: string): void {
    if (this.checkTimer) clearTimeout(this.checkTimer);
    if (!value) {
      this.availability.set('idle');
      return;
    }
    if (!USERNAME_PATTERN.test(value)) {
      this.availability.set('invalid');
      this.availabilityMessage.set(this.t('onboarding.invalid'));
      return;
    }
    this.availability.set('checking');
    this.checkTimer = setTimeout(async () => {
      try {
        const result = await this.profiles.checkUsername(value);
        if (this.normalized() !== value) return;
        this.availability.set(result.available ? 'available' : 'taken');
        this.availabilityMessage.set(this.t(result.available ? 'onboarding.available' : 'onboarding.taken'));
      } catch (error) {
        if (this.normalized() !== value) return;
        this.availability.set('invalid');
        this.availabilityMessage.set(this.errors.message(error, 'onboarding.invalidName'));
      }
    }, 350);
  }

  async submit(): Promise<void> {
    if (!this.valid() || this.submitting()) return;
    this.submitting.set(true);
    this.error.set(null);
    try {
      const profile = await this.profiles.create({
        username: this.normalized(),
        displayName: this.displayName().trim(),
        headline: this.headline().trim() || null,
        avatarUrl: this.auth.user()?.avatarUrl ?? null,
      });
      this.auth.patchUser({ hasProfile: true, username: profile.username });
      this.toast.success(this.t('onboarding.created'));
      await this.router.navigateByUrl(this.urls.dashboard());
    } catch (error) {
      this.error.set(this.errors.message(error, 'onboarding.error'));
    } finally {
      this.submitting.set(false);
    }
  }
}

function suggestUsername(email: string): string {
  const local = email.split('@')[0] ?? '';
  const cleaned = local
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9._-]/g, '')
    .replace(/[._-]{2,}/g, '.')
    .replace(/^[._-]+|[._-]+$/g, '');
  return cleaned.slice(0, 30);
}
