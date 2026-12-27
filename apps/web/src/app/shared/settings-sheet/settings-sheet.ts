import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, output, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ScrollChainDirective } from '../motion/scroll-chain.directive';
import { closeSheet, openSheet } from '../motion/sheet-anim';
import { SheetDrag } from '../motion/sheet-drag';
import { ReferralsService } from '../../core/api/referrals.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConsentService } from '../../core/consent/consent.service';
import { I18nService } from '../../core/i18n/i18n.service';
import type { LocaleCode } from '../../core/i18n/locales';
import { LocalizedRoutes } from '../../core/i18n/localized-routes';
import { MotionService } from '../../core/motion/motion';
import { ScrollLockService } from '../../core/motion/scroll-lock';
import { ProfileViewIntent } from '../../core/ui/profile-view.intent';
import { ToastService } from '../toast/toast';

@Component({
  selector: 'app-settings-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ScrollChainDirective],
  host: {
    popover: 'manual',
    '(keydown.escape)': 'dismiss()',
  },
  templateUrl: './settings-sheet.html',
  styleUrl: './settings-sheet.scss',
})
export class SettingsSheet {
  readonly close = output<void>();

  readonly auth = inject(AuthService);
  readonly urls = inject(LocalizedRoutes);
  private readonly referrals = inject(ReferralsService);
  private readonly consent = inject(ConsentService);
  private readonly profileView = inject(ProfileViewIntent);
  private readonly router = inject(Router);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;
  readonly isAdmin = computed(() => this.auth.user()?.role === 'ADMIN');
  readonly creditCents = this.referrals.creditCents;
  readonly hasCredit = computed(() => this.creditCents() > 0);
  readonly creditLabel = computed(() => this.i18n.formatCurrency(this.creditCents()));
  readonly automatic = computed(() => this.i18n.manualChoice() === null);
  readonly localeOpen = signal(false);
  readonly canShare = computed(() => Boolean(this.auth.user()?.username));
  readonly localeLabel = computed(() => {
    if (this.automatic()) return this.t('locale.auto');
    const active = this.i18n.locale();
    return this.i18n.available.find((option) => option.code === active)?.endonym ?? active;
  });
  readonly regionLabel = computed(() => {
    const detection = this.i18n.detection();
    const parts = [detection.city, detection.region, detection.country].filter((part): part is string => Boolean(part));
    return parts.length > 0 ? parts.join(' · ') : this.t('locale.regionUnknown');
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly motion = inject(MotionService);
  private readonly scrollLock = inject(ScrollLockService);
  private readonly toast = inject(ToastService);

  private closing = false;

  readonly drag = new SheetDrag({
    sheet: () => this.sheet,
    scrim: () => this.scrim,
    close: () => this.dismiss(),
    reducedMotion: () => this.motion.reducedMotion(),
  });

  constructor() {
    this.scrollLock.lock();
    inject(DestroyRef).onDestroy(() => this.scrollLock.unlock());
    afterNextRender(() => {
      const host = this.host.nativeElement as HTMLElement & { showPopover?: () => void };
      try {
        host.showPopover?.();
      } catch {
        /* popover indisponível: o componente segue como overlay comum */
      }
      this.enter();
    });
  }

  private get scrim(): HTMLElement | null {
    return this.host.nativeElement.querySelector('.scrim');
  }

  private get sheet(): HTMLElement | null {
    return this.host.nativeElement.querySelector('.sheet');
  }

  private enter(): void {
    const { scrim, sheet } = this;
    if (this.motion.reducedMotion()) {
      if (scrim) scrim.style.opacity = '1';
      if (sheet) sheet.style.transform = 'translateY(0)';
      return;
    }
    openSheet(scrim, sheet);
  }

  dismiss(): void {
    if (this.closing) return;
    this.closing = true;
    const { scrim, sheet } = this;
    const done = (): void => this.close.emit();

    if (this.motion.reducedMotion() || !sheet) {
      done();
      return;
    }
    closeSheet(scrim, sheet, done);
  }

  openCredit(): void {
    this.profileView.request();
    void this.router.navigateByUrl(this.urls.dashboard());
    this.dismiss();
  }

  openPrivacy(): void {
    this.consent.openPreferences();
    this.dismiss();
  }

  toggleLocale(): void {
    const open = !this.localeOpen();
    this.localeOpen.set(open);
    if (!open) return;
    this.document.defaultView?.requestAnimationFrame(() => {
      const panel = this.host.nativeElement.querySelector('.locale-panel');
      panel?.scrollIntoView({ block: 'nearest', behavior: this.motion.reducedMotion() ? 'auto' : 'smooth' });
    });
  }

  async pickLocale(code: LocaleCode): Promise<void> {
    await this.i18n.use(code);
  }

  async pickAutomaticLocale(): Promise<void> {
    await this.i18n.useAutomatic();
  }

  async share(): Promise<void> {
    const username = this.auth.user()?.username;
    if (!username) return;
    const url = `${this.document.location.origin}/${username}`;
    const title = this.auth.user()?.name ?? username;
    const view = this.document.defaultView;
    const nav = view?.navigator as (Navigator & { share?: (data: ShareData) => Promise<void> }) | undefined;
    if (nav?.share) {
      try {
        await nav.share({ title, url });
      } catch {
        /* a pessoa cancelou o compartilhamento */
      }
      return;
    }
    try {
      await nav?.clipboard.writeText(url);
      this.toast.success(this.t('dashboard.toast.copied'));
    } catch {
      this.toast.error(this.t('dashboard.toast.copyError'));
    }
  }

  logout(): void {
    this.close.emit();
    void this.auth.logout();
  }
}
