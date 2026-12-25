import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { animate } from 'animejs';
import { I18nService } from '../../core/i18n/i18n.service';
import { MotionService } from '../../core/motion/motion';
import { PwaService } from '../../core/pwa/pwa.service';
import { SHEET_MS, closeSheet, openSheet, sheetEase } from '../motion/sheet-anim';
import { SheetDrag } from '../motion/sheet-drag';
import { ToastService } from '../toast/toast';

type Device = 'ios' | 'android';

interface Step {
  key: string;
  icon: string;
}

const STEPS: Record<Device, Step[]> = {
  ios: [
    { key: 'pwa.ios.step1', icon: 'M12 3.4v11M12 3.4 8.8 6.7M12 3.4l3.2 3.3M7.6 10.6H6.4A2.4 2.4 0 0 0 4 13v6.2a2.4 2.4 0 0 0 2.4 2.4h11.2a2.4 2.4 0 0 0 2.4-2.4V13a2.4 2.4 0 0 0-2.4-2.4h-1.2' },
    { key: 'pwa.ios.step2', icon: 'M12 7.6v8.8M7.6 12h8.8M6.8 3.6h10.4a3.2 3.2 0 0 1 3.2 3.2v10.4a3.2 3.2 0 0 1-3.2 3.2H6.8a3.2 3.2 0 0 1-3.2-3.2V6.8a3.2 3.2 0 0 1 3.2-3.2z' },
    { key: 'pwa.ios.step3', icon: 'M4.6 12.6 9.2 17.3 19.4 7' },
  ],
  android: [
    { key: 'pwa.android.step1', icon: 'M12 5.2h.01M12 12h.01M12 18.8h.01' },
    { key: 'pwa.android.step2', icon: 'M12 3.6v10m0 0 3.6-3.5M12 13.6l-3.6-3.5M4.6 16.4v2a2.4 2.4 0 0 0 2.4 2.4h10a2.4 2.4 0 0 0 2.4-2.4v-2' },
    { key: 'pwa.android.step3', icon: 'M4.6 12.6 9.2 17.3 19.4 7' },
  ],
};

const PERKS = [
  { key: 'pwa.perk.fullscreen', icon: 'M4 9V5.6A1.6 1.6 0 0 1 5.6 4H9M15 4h3.4A1.6 1.6 0 0 1 20 5.6V9M20 15v3.4a1.6 1.6 0 0 1-1.6 1.6H15M9 20H5.6A1.6 1.6 0 0 1 4 18.4V15' },
  { key: 'pwa.perk.fast', icon: 'M13.2 3 5.8 13.3h5L10.8 21l7.4-10.3h-5L13.2 3z' },
  { key: 'pwa.perk.home', icon: 'M4.6 10.4 12 4.3l7.4 6.1v8.1a1.6 1.6 0 0 1-1.6 1.6H6.2a1.6 1.6 0 0 1-1.6-1.6v-8.1zM9.6 20.1v-6h4.8v6' },
];

@Component({
  selector: 'app-install-prompt',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.on]': 'open()',
    '(keydown.escape)': 'later()',
  },
  templateUrl: './install-prompt.html',
  styleUrl: './install-prompt.scss',
})
export class InstallPrompt {
  private readonly pwa = inject(PwaService);
  private readonly toast = inject(ToastService);
  private readonly motion = inject(MotionService);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly open = signal(false);
  readonly busy = signal(false);
  readonly device = signal<Device>(this.pwa.platform() === 'ios' ? 'ios' : 'android');
  readonly nativeReady = computed(() => this.pwa.nativePrompt());
  readonly steps = computed(() => STEPS[this.device()].map((step, index) => ({ ...step, index: index + 1 })));
  readonly perks = PERKS;
  readonly devices: { id: Device; label: string; icon: string }[] = [
    {
      id: 'ios',
      label: 'pwa.tab.ios',
      icon: 'M16.3 12.7c0-2 1.6-3 1.7-3.1-1-1.4-2.4-1.6-2.9-1.6-1.2-.1-2.4.7-3 .7-.6 0-1.6-.7-2.6-.7-1.3 0-2.6.8-3.2 2-1.4 2.4-.4 6 1 8 .7 1 1.5 2 2.5 2 1 0 1.4-.6 2.6-.6s1.5.6 2.6.6 1.7-.9 2.4-1.8c.7-1 1-2 1-2.1 0 0-2-.8-2.1-3.4zM14.4 6.3c.5-.7.9-1.6.8-2.6-.8 0-1.8.5-2.4 1.2-.5.6-1 1.6-.8 2.5.9.1 1.8-.4 2.4-1.1z',
    },
    {
      id: 'android',
      label: 'pwa.tab.android',
      icon: 'M6.9 9.4h10.2a.6.6 0 0 1 .6.6v6.6a1.4 1.4 0 0 1-1.4 1.4H7.7a1.4 1.4 0 0 1-1.4-1.4V10a.6.6 0 0 1 .6-.6zM4.6 10.6v4.2M19.4 10.6v4.2M9.6 18v2.2M14.4 18v2.2M8.6 4.2l1 1.8M15.4 4.2l-1 1.8M7.4 7.6c.8-1 2.6-1.8 4.6-1.8s3.8.8 4.6 1.8',
    },
  ];

  readonly drag = new SheetDrag({
    sheet: () => this.card,
    scrim: () => this.scrim,
    close: () => this.later(),
    reducedMotion: () => this.motion.reducedMotion() || !this.motion.compact(),
  });

  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => this.clearTimer());
    afterNextRender(() => this.schedule());
  }

  confirm(): void {
    if (this.nativeReady()) {
      void this.installNative();
      return;
    }
    this.pwa.acknowledge();
    this.dismiss();
  }

  later(): void {
    this.pwa.snooze();
    this.dismiss();
  }

  private async installNative(): Promise<void> {
    this.busy.set(true);
    const outcome = await this.pwa.install();
    this.busy.set(false);
    if (outcome === 'accepted') {
      this.toast.success(this.t('pwa.toast.installed'));
      this.dismiss();
      return;
    }
    if (outcome === 'unavailable') return;
    this.toast.show(this.t('pwa.toast.later'));
    this.dismiss();
  }

  private schedule(): void {
    if (!this.pwa.dueNow()) return;
    const tick = () => {
      if (this.document.documentElement.classList.contains('lg-booting')) {
        this.timer = setTimeout(tick, 260);
        return;
      }
      this.timer = setTimeout(() => this.reveal(), 820);
    };
    this.timer = setTimeout(tick, 420);
  }

  private reveal(): void {
    this.open.set(true);
    afterNextRender(() => this.enter(), { injector: this.injector });
  }

  private enter(): void {
    const { scrim, card } = this;
    card?.focus({ preventScroll: true });
    if (this.motion.reducedMotion()) {
      if (scrim) scrim.style.opacity = '1';
      if (card) {
        card.style.transform = 'none';
        card.style.opacity = '1';
      }
      return;
    }
    if (this.motion.compact()) {
      openSheet(scrim, card);
      return;
    }
    if (scrim) animate(scrim, { opacity: [0, 1], duration: SHEET_MS, ease: 'outQuad' });
    if (card) animate(card, { opacity: [0, 1], scale: [0.94, 1], translateY: [26, 0], duration: 620, ease: sheetEase });
  }

  private dismiss(): void {
    this.clearTimer();
    const { scrim, card } = this;
    const finish = () => this.open.set(false);
    if (this.motion.reducedMotion() || !card) {
      finish();
      return;
    }
    if (this.motion.compact()) {
      closeSheet(scrim, card, finish);
      return;
    }
    if (scrim) animate(scrim, { opacity: 0, duration: 280, ease: 'inOutQuad' });
    animate(card, { opacity: 0, scale: 0.96, translateY: 14, duration: 280, ease: 'inQuad', onComplete: finish });
  }

  private clearTimer(): void {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
  }

  private get scrim(): HTMLElement | null {
    return this.host.nativeElement.querySelector('.scrim');
  }

  private get card(): HTMLElement | null {
    return this.host.nativeElement.querySelector('.card');
  }
}
