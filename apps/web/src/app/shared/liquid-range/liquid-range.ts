import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  ViewEncapsulation,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';

const BOUNCE_MS = 320;
const THUMB_PX = 62;

@Component({
  selector: 'app-liquid-range',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    '[class.lr-glyph]': "glyph() === 'brightness'",
    '[class.lr-angle]': "glyph() === 'angle'",
  },
  template: `
    <div class="slider" #slider [style.--lr-ang]="glyphAngle()">
      @if (glyph() === 'angle') {
        <span class="glyph-angle" aria-hidden="true">
          <svg viewBox="0 0 34 32">
            <path d="M7 25h22" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none" opacity="0.5" />
            <g class="arm">
              <path d="M7 25h19" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none" />
            </g>
            <path class="arc" d="M19 25a12 12 0 0 0-2.1-6.8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" fill="none" opacity="0.45" />
          </svg>
        </span>
      }
      @if (glyph() === 'brightness') {
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor" class="size-4" aria-hidden="true">
          <path d="M8 1a.75.75 0 0 1 .75.75v1.5a.75.75 0 0 1-1.5 0v-1.5A.75.75 0 0 1 8 1ZM10.5 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM12.95 4.11a.75.75 0 1 0-1.06-1.06l-1.062 1.06a.75.75 0 0 0 1.061 1.062l1.06-1.061ZM15 8a.75.75 0 0 1-.75.75h-1.5a.75.75 0 0 1 0-1.5h1.5A.75.75 0 0 1 15 8ZM11.89 12.95a.75.75 0 0 0 1.06-1.06l-1.06-1.062a.75.75 0 0 0-1.062 1.061l1.061 1.06ZM8 12a.75.75 0 0 1 .75.75v1.5a.75.75 0 0 1-1.5 0v-1.5A.75.75 0 0 1 8 12ZM5.172 11.89a.75.75 0 0 0-1.061-1.062L3.05 11.89a.75.75 0 1 0 1.06 1.06l1.06-1.06ZM4 8a.75.75 0 0 1-.75.75h-1.5a.75.75 0 0 1 0-1.5h1.5A.75.75 0 0 1 4 8ZM4.11 5.172A.75.75 0 0 0 5.173 4.11L4.11 3.05a.75.75 0 1 0-1.06 1.06l1.06 1.06Z" />
        </svg>
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="size-6" aria-hidden="true">
          <path d="M12 2.25a.75.75 0 0 1 .75.75v2.25a.75.75 0 0 1-1.5 0V3a.75.75 0 0 1 .75-.75ZM7.5 12a4.5 4.5 0 1 1 9 0 4.5 4.5 0 0 1-9 0ZM18.894 6.166a.75.75 0 0 0-1.06-1.06l-1.591 1.59a.75.75 0 1 0 1.06 1.061l1.591-1.59ZM21.75 12a.75.75 0 0 1-.75.75h-2.25a.75.75 0 0 1 0-1.5H21a.75.75 0 0 1 .75.75ZM17.834 18.894a.75.75 0 0 0 1.06-1.06l-1.59-1.591a.75.75 0 1 0-1.061 1.06l1.59 1.591ZM12 18a.75.75 0 0 1 .75.75V21a.75.75 0 0 1-1.5 0v-2.25A.75.75 0 0 1 12 18ZM7.758 17.303a.75.75 0 0 0-1.061-1.06l-1.591 1.59a.75.75 0 0 0 1.06 1.061l1.591-1.59ZM6 12a.75.75 0 0 1-.75.75H3a.75.75 0 0 1 0-1.5h2.25A.75.75 0 0 1 6 12ZM6.697 7.757a.75.75 0 0 0 1.06-1.06l-1.59-1.591a.75.75 0 0 0-1.061 1.06l1.59 1.591Z" />
        </svg>
      }
      <div class="knockout" aria-hidden="true">
        <div class="slider__fill"></div>
        <div class="indicator indicator--masked">
          <div class="mask"></div>
        </div>
      </div>
      <div class="slider__track">
        <input
          #input
          tabindex="0"
          type="range"
          [attr.id]="inputId()"
          [attr.aria-label]="ariaLabel()"
          [min]="min()"
          [max]="max()"
          [step]="step()"
          [disabled]="disabled()"
          (input)="onInput()"
          (pointerdown)="onPointerDown($event)"
        />
        <div class="indicator__liquid" aria-hidden="true">
          <div class="shadow"></div>
          <div class="wrapper">
            <div class="liquids liquids--track">
              <div class="liquid__shadow"></div>
              <div class="liquid__track"></div>
            </div>
            <div class="liquids liquids--fill">
              <div class="liquid__shadow"></div>
              <div class="liquid__track"></div>
            </div>
          </div>
          <div class="cover"></div>
        </div>
      </div>
    </div>
  `,
  styleUrl: './liquid-range.scss',
})
export class LiquidRange {
  readonly value = input(0);
  readonly min = input(0);
  readonly max = input(100);
  readonly step = input(1);
  readonly ariaLabel = input('');
  readonly inputId = input<string | null>(null);
  readonly disabled = input(false);
  readonly glyph = input<'brightness' | 'angle' | 'none'>('none');
  readonly valueChange = output<number>();

  private readonly document = inject(DOCUMENT);
  private readonly sliderRef = viewChild.required<ElementRef<HTMLElement>>('slider');
  private readonly inputRef = viewChild.required<ElementRef<HTMLInputElement>>('input');

  readonly glyphAngle = computed(() => {
    const span = this.max() - this.min() || 1;
    const fraction = Math.min(1, Math.max(0, (this.value() - this.min()) / span));
    return `${Math.round(12 + fraction * 66)}deg`;
  });

  private readonly timelined = computed(() =>
    typeof CSS !== 'undefined' && CSS.supports?.('(animation-timeline: view()) and (animation-range: 0 100%)'),
  );
  private bounceTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    afterNextRender(() => {
      this.inputRef().nativeElement.value = String(this.value());
      this.paint();
    });
    effect(() => {
      const value = this.value();
      const input = this.inputRef?.().nativeElement;
      if (!input) return;
      if (input.value !== String(value)) input.value = String(value);
      this.paint();
    });
  }

  onInput(): void {
    const input = this.inputRef().nativeElement;
    this.paint();
    this.bounce(input);
    this.valueChange.emit(Number(input.value));
  }

  onPointerDown(event: PointerEvent): void {
    if (this.disabled()) return;
    const slider = this.sliderRef().nativeElement;
    const input = this.inputRef().nativeElement;
    const pointerId = event.pointerId;

    event.preventDefault();
    input.focus({ preventScroll: true });
    slider.dataset['active'] = 'true';
    this.jumpTo(event, input);

    try {
      input.setPointerCapture(pointerId);
    } catch {
      /* no pointer capture available */
    }

    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      slider.dataset['sliding'] = 'true';
      slider.style.setProperty('--delta', String(Math.min(Math.abs(next.movementX || 0), 5)));
      this.jumpTo(next, input);
    };
    const release = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      slider.style.setProperty('--delta', '0');
      slider.dataset['sliding'] = 'false';
      slider.dataset['active'] = 'false';
      input.removeEventListener('pointermove', move);
      input.removeEventListener('pointerup', release);
      input.removeEventListener('pointercancel', release);
      this.document.removeEventListener('pointerup', release);
      this.document.removeEventListener('pointercancel', release);
      try {
        input.releasePointerCapture(pointerId);
      } catch {
        /* capture already released */
      }
    };

    input.addEventListener('pointermove', move);
    input.addEventListener('pointerup', release);
    input.addEventListener('pointercancel', release);
    this.document.addEventListener('pointerup', release);
    this.document.addEventListener('pointercancel', release);
  }

  private jumpTo(event: PointerEvent, input: HTMLInputElement): void {
    const { left, width } = input.getBoundingClientRect();
    if (width <= 0) return;
    const min = Number(input.min);
    const max = Number(input.max);
    const step = Number(input.step) || 1;
    const thumb = Math.min(THUMB_PX, width);
    const span = width - thumb;
    const ratio = span > 0 ? (event.clientX - left - thumb / 2) / span : 0;
    const clamped = Math.min(1, Math.max(0, ratio));
    const raw = min + (max - min) * clamped;
    const decimals = (String(step).split('.')[1] ?? '').length;
    const snapped = Math.min(max, Math.max(min, min + Math.round((raw - min) / step) * step));
    const next = Number(snapped.toFixed(decimals));
    if (input.value === String(next)) {
      this.paint();
      return;
    }
    input.value = String(next);
    this.paint();
    this.bounce(input);
    this.valueChange.emit(next);
  }

  private paint(): void {
    if (this.timelined()) return;
    const slider = this.sliderRef?.().nativeElement;
    const input = this.inputRef?.().nativeElement;
    if (!slider || !input) return;
    const span = Number(input.max) - Number(input.min) || 1;
    const percent = ((Number(input.value) - Number(input.min)) / span) * 100;
    const liquid = percent <= 10 ? (percent / 10) * 50 : percent <= 80 ? 50 : 50 + ((percent - 80) / 20) * 50;
    slider.style.setProperty('--slider-complete', String(Math.round(percent)));
    slider.style.setProperty('--slider-liquid', String(Math.round(liquid)));
  }

  private bounce(input: HTMLInputElement): void {
    const slider = this.sliderRef().nativeElement;
    if (this.bounceTimer) return;
    const edge = input.value === input.max ? 'top' : input.value === input.min ? 'bottom' : null;
    if (!edge) return;
    slider.dataset['bounce'] = edge;
    this.bounceTimer = setTimeout(() => {
      delete slider.dataset['bounce'];
      this.bounceTimer = null;
    }, BOUNCE_MS);
  }
}
