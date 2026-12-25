import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, input, signal } from '@angular/core';
import { animate, spring, utils } from 'animejs';
import { I18nService } from '../../../core/i18n/i18n.service';
import { MotionService } from '../../../core/motion/motion';
import { BioScreen, type BioData } from '../../../shared/bio-screen/bio-screen';

const HINT_KEY = 'loopgate.peekHint';
const HINT_MS = 5200;
const OPEN_SPRING = { stiffness: 230, damping: 23, mass: 0.9 };
const CLOSE_MS = 190;

@Component({
  selector: 'app-quick-peek',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BioScreen],
  template: `
    <button
      type="button"
      class="peek-btn liquid-glass rich"
      [attr.aria-label]="t('peek.aria')"
      [attr.aria-expanded]="open()"
      (click)="toggle()"
    >
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="6.6" y="2.6" width="10.8" height="18.8" rx="3" stroke="currentColor" stroke-width="1.7" />
        <path d="M10.4 5.3h3.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
        <path d="M9.6 10.4h4.8M9.6 13.6h4.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity="0.55" />
      </svg>
    </button>

    @if (hint()) {
      <p class="peek-hint liquid-glass rich" role="status">{{ t('peek.hint') }}</p>
    }

    @if (open()) {
      <div class="peek-panel">
        <div class="panel-card">
          <app-bio-screen [data]="data()" [bare]="true" />
        </div>
      </div>
    }
  `,
  styleUrl: './quick-peek.scss',
})
export class QuickPeek {
  readonly data = input.required<BioData>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly motion = inject(MotionService);
  private readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly open = signal(false);
  readonly hint = signal(false);
  private hintTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    afterNextRender(() => {
      this.birth();
      this.maybeHint();
    });
  }

  private get button(): HTMLElement | null {
    return this.host.nativeElement.querySelector('.peek-btn');
  }

  private birth(): void {
    const button = this.button;
    if (!button) return;
    if (this.motion.reducedMotion()) {
      utils.set(button, { opacity: 1, translateY: '0%', scaleX: 1, scaleY: 1 });
      return;
    }
    utils.set(button, { opacity: 0, translateY: '72%', scaleX: 0.56, scaleY: 0.34 });
    animate(button, {
      keyframes: [
        { translateY: '72%', scaleX: 0.56, scaleY: 0.34, opacity: 0.45 },
        { translateY: '34%', scaleX: 0.72, scaleY: 1.22, opacity: 1 },
        { translateY: '0%', scaleX: 1.12, scaleY: 0.88 },
        { translateY: '0%', scaleX: 1, scaleY: 1 },
      ],
      duration: 620,
      ease: 'outCubic',
    });
  }

  private maybeHint(): void {
    let seen = false;
    try {
      seen = this.document.defaultView?.localStorage?.getItem(HINT_KEY) === '1';
    } catch {
      seen = true;
    }
    if (seen) return;
    this.hint.set(true);
    try {
      this.document.defaultView?.localStorage?.setItem(HINT_KEY, '1');
    } catch {
      /* armazenamento indisponível: a dica some pelo temporizador */
    }
    this.hintTimer = setTimeout(() => this.hint.set(false), HINT_MS);
  }

  toggle(): void {
    if (this.hintTimer) clearTimeout(this.hintTimer);
    this.hint.set(false);
    if (this.open()) {
      this.close();
      return;
    }
    this.open.set(true);
    if (this.motion.reducedMotion()) return;
    requestAnimationFrame(() => {
      const card = this.host.nativeElement.querySelector('.panel-card');
      if (!card) return;
      animate(card, {
        opacity: [0, 1],
        scale: [0.42, 1],
        translateY: [26, 0],
        duration: 430,
        ease: spring(OPEN_SPRING),
      });
    });
  }

  private close(): void {
    const card = this.host.nativeElement.querySelector('.panel-card');
    if (!card || this.motion.reducedMotion()) {
      this.open.set(false);
      return;
    }
    animate(card, {
      opacity: 0,
      scale: 0.5,
      translateY: 18,
      duration: CLOSE_MS,
      ease: 'inQuad',
      onComplete: () => this.open.set(false),
    });
  }
}
