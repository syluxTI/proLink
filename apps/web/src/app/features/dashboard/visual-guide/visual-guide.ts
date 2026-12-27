import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, inject, output, viewChild } from '@angular/core';
import { animate, spring, stagger, utils } from 'animejs';
import { I18nService } from '../../../core/i18n/i18n.service';
import { MotionService } from '../../../core/motion/motion';
import { ScrollLockService } from '../../../core/motion/scroll-lock';

@Component({
  selector: 'app-visual-guide',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    popover: 'manual',
    '(keydown.escape)': 'close.emit()',
  },
  template: `
    <div class="scrim" (click)="close.emit()"></div>

    <section class="sheet liquid-glass rich" #sheet role="dialog" aria-modal="true" [attr.aria-label]="t('guide.aria')">
      <header class="head">
        <div>
          <p class="eyebrow">{{ t('guide.eyebrow') }}</p>
          <h2>{{ t('guide.title') }}</h2>
          <p class="lede">{{ t('guide.lede') }}</p>
        </div>
        <button type="button" class="close" [attr.aria-label]="t('common.close')" (click)="close.emit()">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
        </button>
      </header>

      <div class="cards">
        <article class="card-one">
          <figure class="art">
            <svg viewBox="0 0 220 300" role="img" [attr.aria-label]="t('guide.one.title')">
              <defs>
                <linearGradient id="g-screen" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stop-color="currentColor" stop-opacity="0.1" />
                  <stop offset="1" stop-color="currentColor" stop-opacity="0.03" />
                </linearGradient>
              </defs>
              <rect x="22" y="12" width="176" height="276" rx="28" fill="url(#g-screen)" stroke="currentColor" stroke-opacity="0.18" />
              <rect x="88" y="24" width="44" height="6" rx="3" fill="currentColor" fill-opacity="0.16" />

              <rect class="tile" x="38" y="52" width="68" height="68" rx="16" fill="currentColor" fill-opacity="0.14" />
              <rect class="tile" x="114" y="52" width="68" height="68" rx="16" fill="currentColor" fill-opacity="0.1" />
              <rect class="tile" x="38" y="128" width="144" height="68" rx="16" fill="currentColor" fill-opacity="0.12" />
              <rect class="tile" x="38" y="204" width="68" height="68" rx="16" fill="currentColor" fill-opacity="0.09" />
              <rect class="tile" x="114" y="204" width="68" height="68" rx="16" fill="currentColor" fill-opacity="0.13" />

              <g class="play" transform="translate(110 162)">
                <circle r="17" fill="currentColor" fill-opacity="0.9" />
                <path d="M-5 -7l12 7-12 7z" fill="var(--sheet-bg, #0b0b0d)" />
              </g>

              <g class="chips" font-family="var(--font-mark)" font-size="9" letter-spacing="1">
                <g transform="translate(34 288)">
                  <rect x="0" y="-11" width="48" height="16" rx="8" fill="currentColor" fill-opacity="0.16" />
                  <text x="24" y="1" text-anchor="middle" fill="currentColor" fill-opacity="0.75">IMG</text>
                </g>
                <g transform="translate(88 288)">
                  <rect x="0" y="-11" width="48" height="16" rx="8" fill="currentColor" fill-opacity="0.16" />
                  <text x="24" y="1" text-anchor="middle" fill="currentColor" fill-opacity="0.75">VÍDEO</text>
                </g>
                <g transform="translate(142 288)">
                  <rect x="0" y="-11" width="44" height="16" rx="8" fill="currentColor" fill-opacity="0.26" />
                  <text x="22" y="1" text-anchor="middle" fill="currentColor" fill-opacity="0.9">IA</text>
                </g>
              </g>
            </svg>
          </figure>
          <h3>{{ t('guide.one.title') }}</h3>
          <p>{{ t('guide.one.text') }}</p>
          <ul>
            <li>{{ t('guide.one.a') }}</li>
            <li>{{ t('guide.one.b') }}</li>
            <li>{{ t('guide.one.c') }}</li>
          </ul>
        </article>

        <article class="card-two">
          <figure class="art">
            <svg viewBox="0 0 220 300" role="img" [attr.aria-label]="t('guide.two.title')">
              <defs>
                <linearGradient id="g-brand" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stop-color="currentColor" stop-opacity="0.22" />
                  <stop offset="1" stop-color="currentColor" stop-opacity="0.05" />
                </linearGradient>
              </defs>
              <rect x="22" y="12" width="176" height="276" rx="28" fill="url(#g-brand)" stroke="currentColor" stroke-opacity="0.18" />

              <g class="person">
                <ellipse cx="110" cy="92" rx="26" ry="27" fill="currentColor" fill-opacity="0.85" />
                <path d="M74 132c0-18 16-28 36-28s36 10 36 28z" fill="currentColor" fill-opacity="0.85" />
              </g>

              <g class="brand">
                <rect x="60" y="142" width="100" height="11" rx="5.5" fill="currentColor" fill-opacity="0.9" />
                <rect x="78" y="160" width="64" height="6" rx="3" fill="currentColor" fill-opacity="0.4" />
              </g>

              <rect class="stage" x="38" y="180" width="144" height="62" rx="18" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-opacity="0.2" />
              <g class="play" transform="translate(110 211)">
                <circle r="15" fill="currentColor" fill-opacity="0.9" />
                <path d="M-4.5 -6l10.5 6-10.5 6z" fill="var(--sheet-bg, #0b0b0d)" />
              </g>

              <g class="dots">
                <circle class="dot" cx="70" cy="264" r="11" fill="currentColor" fill-opacity="0.2" />
                <circle class="dot" cx="97" cy="264" r="11" fill="currentColor" fill-opacity="0.2" />
                <circle class="dot" cx="124" cy="264" r="11" fill="currentColor" fill-opacity="0.2" />
                <circle class="dot" cx="151" cy="264" r="11" fill="currentColor" fill-opacity="0.2" />
              </g>
            </svg>
          </figure>
          <h3>{{ t('guide.two.title') }}</h3>
          <p>{{ t('guide.two.text') }}</p>
          <ul>
            <li>{{ t('guide.two.a') }}</li>
            <li>{{ t('guide.two.b') }}</li>
            <li>{{ t('guide.two.c') }}</li>
          </ul>
        </article>
      </div>

      <footer class="foot">
        <p class="note">{{ t('guide.foot') }}</p>
        <button type="button" class="btn btn-primary btn-sm" (click)="close.emit()">{{ t('common.done') }}</button>
      </footer>
    </section>
  `,
  styleUrl: './visual-guide.scss',
})
export class VisualGuide {
  private readonly overlayHost = inject<ElementRef<HTMLElement & { showPopover?: () => void }>>(ElementRef);

  private readonly overlayBoot = afterNextRender(() => {
    try {
      this.overlayHost.nativeElement.showPopover?.();
    } catch {
      /* sem popover: segue como overlay fixo */
    }
  });

  readonly close = output<void>();

  private readonly motion = inject(MotionService);
  private readonly scrollLock = inject(ScrollLockService);
  private readonly sheetRef = viewChild<ElementRef<HTMLElement>>('sheet');
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  constructor() {
    this.scrollLock.lock();
    inject(DestroyRef).onDestroy(() => this.scrollLock.unlock());
    afterNextRender(() => {
      if (this.motion.reducedMotion()) return;
      const sheet = this.sheetRef()?.nativeElement;
      if (!sheet) return;
      animate(sheet, {
        opacity: [0, 1],
        translateY: [26, 0],
        scale: [0.975, 1],
        duration: 760,
        ease: spring({ stiffness: 180, damping: 22 }),
      });
      const art = Array.from(sheet.querySelectorAll('.tile, .dot, .chips g, .stage, .brand rect, .person'));
      if (art.length > 0) {
        utils.set(art, { opacity: 0 });
        animate(art, { opacity: [0, 1], duration: 520, delay: stagger(42, { start: 180 }), ease: 'outQuad' });
      }
      const plays = Array.from(sheet.querySelectorAll('.play'));
      if (plays.length > 0) {
        utils.set(plays, { opacity: 0, scale: 0.6 });
        animate(plays, { opacity: [0, 1], scale: [0.6, 1], duration: 700, delay: stagger(120, { start: 420 }), ease: spring({ stiffness: 200, damping: 18 }) });
      }
    });
  }
}
