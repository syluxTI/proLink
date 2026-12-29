import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterRenderEffect, computed, inject, input, output, untracked } from '@angular/core';
import { animate, spring, utils } from 'animejs';
import { I18nService } from '../../core/i18n/i18n.service';
import { MotionService } from '../../core/motion/motion';

const WAVE_BOUNCE = [0.42, 0.36, 0.3];
const WAVE_SPRING_MS = 130;
const WAVE_GAP = 56;
const DASH = 100;

interface Parts {
  cone: SVGPathElement;
  waves: SVGPathElement[];
  slash: SVGPathElement;
  drop: HTMLElement;
  ripple: HTMLElement;
}

@Component({
  selector: 'app-sound-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="toggle liquid-glass rich"
      [class.compact]="compact()"
      [class.busy]="busy()"
      [class.off]="muted()"
      [disabled]="busy()"
      [attr.aria-pressed]="muted()"
      [attr.aria-label]="label()"
      [title]="label()"
      (click)="tap($event)"
    >
      <span class="flux" aria-hidden="true">
        <span class="drop"></span>
        <span class="ripple"></span>
      </span>
      <svg class="glyph" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
        <path
          class="cone"
          d="M11.7 4.7C12.2 4.2 13.2 4.6 13.2 5.4L13.2 18.6C13.2 19.4 12.2 19.8 11.7 19.3L7.6 15.8L4.8 15.8C4 15.8 3.4 15.2 3.4 14.4L3.4 9.6C3.4 8.8 4 8.2 4.8 8.2L7.6 8.2Z"
          fill="currentColor"
        />
        <path class="wave w1" d="M15.1 9.6a3.4 3.4 0 0 1 0 4.8" />
        <path class="wave w2" d="M17.1 7.6a6.2 6.2 0 0 1 0 8.8" />
        <path class="wave w3" d="M19.1 5.6a9 9 0 0 1 0 12.8" />
        <path class="slash" d="M4.4 4.4 19.6 19.6" pathLength="100" />
      </svg>
    </button>
  `,
  styleUrl: './sound-toggle.scss',
})
export class SoundToggle {
  readonly muted = input(true);
  readonly busy = input(false);
  readonly compact = input(false);
  readonly toggled = output<void>();

  private readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = inject(MotionService);
  private readonly destroyRef = inject(DestroyRef);

  readonly label = computed(() => (this.muted() ? this.t('trailer.sound.unmute') : this.t('trailer.sound.mute')));

  private shown: boolean | null = null;

  constructor() {
    afterRenderEffect(() => {
      const muted = this.muted();
      untracked(() => this.render(muted));
    });

    this.destroyRef.onDestroy(() => {
      const parts = this.parts();
      if (!parts) return;
      utils.remove([parts.cone, ...parts.waves, parts.slash, parts.drop, parts.ripple]);
    });
  }

  tap(event: MouseEvent): void {
    if (this.busy()) return;
    this.markOrigin(event);
    this.toggled.emit();
  }

  private get button(): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>('.toggle');
  }

  private parts(): Parts | null {
    const root = this.host.nativeElement;
    const cone = root.querySelector<SVGPathElement>('.cone');
    const slash = root.querySelector<SVGPathElement>('.slash');
    const drop = root.querySelector<HTMLElement>('.drop');
    const ripple = root.querySelector<HTMLElement>('.ripple');
    const waves = Array.from(root.querySelectorAll<SVGPathElement>('.wave'));
    if (!cone || !slash || !drop || !ripple || waves.length === 0) return null;
    return { cone, waves, slash, drop, ripple };
  }

  private markOrigin(event: MouseEvent): void {
    const button = this.button;
    if (!button) return;
    const center = () => {
      button.style.setProperty('--rx', '50%');
      button.style.setProperty('--ry', '50%');
    };
    if (!event.detail) {
      center();
      return;
    }
    const rect = button.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      center();
      return;
    }
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;
    button.style.setProperty('--rx', `${Math.max(0, Math.min(100, x))}%`);
    button.style.setProperty('--ry', `${Math.max(0, Math.min(100, y))}%`);
  }

  private render(muted: boolean): void {
    const parts = this.parts();
    if (!parts) return;
    const first = this.shown === null;
    const repeat = this.shown === muted;
    this.shown = muted;
    if (first || repeat || this.motion.reducedMotion()) {
      this.settle(parts, muted);
      return;
    }
    this.play(parts, muted);
  }

  private settle(parts: Parts, muted: boolean): void {
    utils.remove([parts.cone, ...parts.waves, parts.slash, parts.drop, parts.ripple]);
    utils.set(parts.cone, { scale: 1, translateX: 0 });
    utils.set(parts.waves, muted ? { opacity: 0, scale: 0.34, translateX: -2.4 } : { opacity: 1, scale: 1, translateX: 0 });
    utils.set(parts.slash, { strokeDashoffset: muted ? 0 : DASH, scale: 1, opacity: 1 });
    utils.set(parts.drop, { opacity: 0, translateX: '0%', scaleX: 1, scaleY: 1 });
    utils.set(parts.ripple, { opacity: 0, scale: 0 });
  }

  private play(parts: Parts, muted: boolean): void {
    utils.remove([parts.cone, ...parts.waves, parts.slash, parts.drop, parts.ripple]);
    this.liquid(parts, muted);
    if (muted) this.silence(parts);
    else this.revive(parts);
  }

  private liquid(parts: Parts, muted: boolean): void {
    const dir = muted ? 1 : -1;
    utils.set(parts.drop, { opacity: 0, translateX: `${-58 * dir}%`, scaleX: 0.5, scaleY: 1.24 });
    animate(parts.drop, {
      keyframes: [
        { translateX: `${-58 * dir}%`, scaleX: 0.5, scaleY: 1.24, opacity: 0 },
        { translateX: `${-14 * dir}%`, scaleX: 1.34, scaleY: 0.76, opacity: 0.92 },
        { translateX: `${24 * dir}%`, scaleX: 0.82, scaleY: 1.16, opacity: 0.58 },
        { translateX: `${62 * dir}%`, scaleX: 0.44, scaleY: 1.3, opacity: 0 },
      ],
      duration: 520,
      ease: 'inOutSine',
    });
    utils.set(parts.ripple, { opacity: 0.62, scale: 0 });
    animate(parts.ripple, { scale: [0, 1], opacity: [0.62, 0], duration: 480, ease: 'outQuad' });
  }

  private silence(parts: Parts): void {
    const total = parts.waves.length;
    parts.waves.forEach((wave, index) => {
      animate(wave, {
        scale: [1, 0.34],
        translateX: [0, -2.4],
        opacity: [1, 0],
        duration: 250,
        delay: (total - 1 - index) * 52,
        ease: 'inBack(2.2)',
      });
    });
    utils.set(parts.slash, { strokeDashoffset: DASH, scale: 1, opacity: 1 });
    animate(parts.slash, { strokeDashoffset: [DASH, 0], duration: 290, delay: 70, ease: 'outQuart' });
    animate(parts.slash, { scale: [1.16, 1], duration: 260, delay: 320, ease: 'outElastic(1.08, 0.42)' });
    animate(parts.cone, {
      keyframes: [
        { translateX: 0, scale: 1 },
        { translateX: -1.6, scale: 0.84 },
        { translateX: 0.4, scale: 1.04 },
        { translateX: 0, scale: 1 },
      ],
      duration: 420,
      ease: 'inOutQuad',
    });
  }

  private revive(parts: Parts): void {
    utils.set(parts.slash, { scale: 1, opacity: 1, strokeDashoffset: 0 });
    animate(parts.slash, { strokeDashoffset: [0, DASH], duration: 220, ease: 'inCubic' });
    parts.waves.forEach((wave, index) => {
      const delay = 110 + index * WAVE_GAP;
      utils.set(wave, { opacity: 0, scale: 0.34, translateX: -2.4 });
      animate(wave, {
        scale: [0.34, 1],
        translateX: [-2.4, 0],
        delay,
        ease: spring({ duration: WAVE_SPRING_MS, bounce: WAVE_BOUNCE[index] ?? 0.3 }),
      });
      animate(wave, { opacity: [0, 1], duration: 190, delay, ease: 'outQuad' });
    });
    animate(parts.cone, {
      keyframes: [
        { scale: 1, translateX: 0 },
        { scale: 1.18, translateX: 0.6 },
        { scale: 1, translateX: 0 },
      ],
      duration: 300,
      delay: 250,
      ease: 'inOutQuad',
    });
  }
}
