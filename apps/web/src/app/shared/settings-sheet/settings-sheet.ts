import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { animate, spring } from 'animejs';
import { closeSheet, openSheet } from '../motion/sheet-anim';
import { ReferralsService } from '../../core/api/referrals.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConsentService } from '../../core/consent/consent.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocalizedRoutes } from '../../core/i18n/localized-routes';
import { MotionService } from '../../core/motion/motion';
import { ProfileViewIntent } from '../../core/ui/profile-view.intent';

const DISMISS_RATIO = 0.28;
const FLICK_VELOCITY = 0.55;

@Component({
  selector: 'app-settings-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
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

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly motion = inject(MotionService);

  private dragging = false;
  private pointer = 0;
  private offset = 0;
  private startedAt = 0;
  private closing = false;

  constructor() {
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

  onPointerDown(event: PointerEvent): void {
    if (this.closing || event.button !== 0) return;
    const sheet = this.sheet;
    if (!sheet) return;
    this.dragging = true;
    this.pointer = event.clientY;
    this.offset = 0;
    this.startedAt = performance.now();
    sheet.style.transition = 'none';
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  }

  onPointerMove(event: PointerEvent): void {
    if (!this.dragging) return;
    const sheet = this.sheet;
    if (!sheet) return;
    const delta = event.clientY - this.pointer;
    this.offset = delta > 0 ? delta : delta * 0.22;
    sheet.style.transform = `translateY(${this.offset}px)`;
  }

  onPointerUp(): void {
    if (!this.dragging) return;
    this.dragging = false;
    const sheet = this.sheet;
    if (!sheet) return;
    const elapsed = Math.max(1, performance.now() - this.startedAt);
    const velocity = this.offset / elapsed;
    const threshold = sheet.getBoundingClientRect().height * DISMISS_RATIO;

    if (this.offset > threshold || velocity > FLICK_VELOCITY) {
      this.dismiss();
      return;
    }
    animate(sheet, {
      translateY: '0%',
      duration: 620,
      ease: spring({ stiffness: 160, damping: 22, mass: 1 }),
    });
    this.offset = 0;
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

  logout(): void {
    this.close.emit();
    void this.auth.logout();
  }
}
