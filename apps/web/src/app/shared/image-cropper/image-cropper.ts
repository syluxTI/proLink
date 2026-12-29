import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { smartCutout } from '../../core/media/grabcut';
import { MotionService } from '../../core/motion/motion';
import { ScrollLockService } from '../../core/motion/scroll-lock';
import { LiquidRange } from '../liquid-range/liquid-range';
import { GeminiFilter } from '../motion/gemini-filter';

const MAX_OUTPUT = 1600;
const MAX_ZOOM = 4;
const MIN_MELT_MS = 1200;

@Component({
  selector: 'app-image-cropper',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LiquidRange, GeminiFilter],
  host: { popover: 'manual', '(window:keydown.escape)': 'cancel.emit()' },
  template: `
    <div class="scrim" (click)="cancel.emit()"></div>
    <section class="sheet" role="dialog" aria-modal="true" [attr.aria-label]="t('cropper.aria')">
      <header>
        <h2>{{ t('cropper.title') }}</h2>
        <p>{{ t('cropper.hint') }}</p>
      </header>

      <div
        class="viewport"
        [class.round]="round()"
        [class.fluid]="fluid()"
        [style.aspect-ratio]="shownAspect()"
        [style.--shot]="shownAspect()"
        #viewport
        (pointerdown)="grab($event)"
        (pointermove)="drag($event)"
        (pointerup)="release($event)"
        (pointercancel)="release($event)"
        (wheel)="wheel($event)"
      >
        @if (src(); as url) {
          <img
            #image
            [src]="url"
            alt=""
            draggable="false"
            (load)="ready($event)"
            [style.transform]="transform()"
          />
        }
        <span class="frame" aria-hidden="true"></span>

        @if (filtering()) {
          <app-gemini-filter (done)="finishFilter()" />
        }

        @if (working()) {
          <span class="melt" aria-hidden="true">
            <span class="melt-veil"></span>
            <span class="melt-blob one"></span>
            <span class="melt-blob two"></span>
            <span class="melt-blob three"></span>
            <span class="melt-sheen"></span>
          </span>
        }
      </div>

      <div class="zoom">
        <div class="zoom-marks" aria-hidden="true">
          <span class="mark small">
            <svg viewBox="0 0 24 24">
              <path d="M4 5a2 2 0 012-2h12a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V5zm2 0v10.6l3.3-3.3a1 1 0 011.4 0l2.3 2.3 4.3-4.3a1 1 0 011.4 0L20 11.6V5H6zm9.5 1.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3z" fill="currentColor" />
            </svg>
          </span>
          <span class="mark large">
            <svg viewBox="0 0 24 24">
              <path d="M4 5a2 2 0 012-2h12a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V5zm2 0v10.6l3.3-3.3a1 1 0 011.4 0l2.3 2.3 4.3-4.3a1 1 0 011.4 0L20 11.6V5H6zm9.5 1.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3z" fill="currentColor" />
            </svg>
          </span>
        </div>
        <app-liquid-range
          class="flush"
          glyph="none"
          [min]="1"
          [max]="maxZoom"
          [step]="0.01"
          [value]="zoom()"
          [ariaLabel]="t('cropper.zoom')"
          (valueChange)="setZoomValue($event)"
        />
      </div>

      <div class="actions" [class.gone]="filtering()" [attr.aria-hidden]="filtering() ? 'true' : null" [attr.inert]="filtering() ? '' : null">
        <button type="button" class="btn btn-ghost" (click)="cancel.emit()">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-primary" (click)="apply()" [disabled]="!loaded() || working() || filtering()">
          {{ working() ? t('cropper.working') : t('cropper.apply') }}
        </button>
      </div>
    </section>
  `,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      z-index: 240;
      width: 100%;
      max-width: 100%;
      height: 100%;
      max-height: 100%;
      margin: 0;
      padding: 0;
      border: 0;
      overflow: visible;
      background: transparent;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    :host(:popover-open) {
      display: flex;
    }
    :host::backdrop {
      background: transparent;
    }
    .scrim {
      position: absolute;
      inset: 0;
      background: rgba(var(--shadow-rgb), var(--scrim-a));
      backdrop-filter: blur(24px) saturate(140%);
      -webkit-backdrop-filter: blur(24px) saturate(140%);
    }
    .sheet {
      position: relative;
      width: min(420px, calc(100% - 32px));
      display: flex;
      flex-direction: column;
      gap: 18px;
      padding: 26px;
      border-radius: var(--radius-xl);
      background: linear-gradient(170deg, var(--film-1) 0%, var(--film-2) 100%), var(--ground-2);
      box-shadow: var(--edge-soft), inset 0 1px 0 var(--film-edge), var(--shadow-l);
      
    }
    header {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    h2 {
      font-size: 20px;
      font-weight: 300;
      letter-spacing: -0.03em;
    }
    header p {
      font-size: 12.5px;
      line-height: 1.6;
      color: var(--text-3);
    }
    .viewport {
      position: relative;
      width: 100%;
      overflow: hidden;
      border-radius: var(--radius-m);
      box-shadow: var(--edge-soft);
      background: rgba(var(--fg-rgb), 0.04);
      touch-action: none;
      cursor: grab;
    }
    .viewport.round {
      border-radius: 50%;
    }
    .viewport:active {
      cursor: grabbing;
    }
    img {
      position: absolute;
      top: 50%;
      left: 50%;
      width: 100%;
      height: auto;
      transform-origin: center;
      will-change: transform;
      user-select: none;
      -webkit-user-drag: none;
    }
    .frame {
      position: absolute;
      inset: 0;
      pointer-events: none;
      border-radius: inherit;
      box-shadow: inset 0 0 0 1px var(--film-edge);
    }
    .melt {
      position: absolute;
      inset: 0;
      border-radius: inherit;
      overflow: hidden;
      pointer-events: none;
      isolation: isolate;
    }
    .melt-veil {
      position: absolute;
      inset: 0;
      backdrop-filter: blur(7px) saturate(150%);
      -webkit-backdrop-filter: blur(7px) saturate(150%);
      background: rgba(var(--shadow-rgb), 0.12);
    }
    .melt-blob {
      position: absolute;
      width: 72%;
      aspect-ratio: 1;
      border-radius: 50%;
      background: radial-gradient(circle at 34% 30%, rgba(255, 255, 255, 0.5) 0%, rgba(255, 255, 255, 0.14) 46%, transparent 68%);
      filter: blur(10px);
      will-change: transform;
      mix-blend-mode: screen;
    }
    .melt-blob.one {
      top: -18%;
      left: -14%;
      animation: melt-a 3.6s cubic-bezier(0.45, 0, 0.55, 1) infinite;
    }
    .melt-blob.two {
      bottom: -22%;
      right: -16%;
      width: 64%;
      animation: melt-b 4s cubic-bezier(0.45, 0, 0.55, 1) infinite;
    }
    .melt-blob.three {
      top: 26%;
      left: 28%;
      width: 46%;
      animation: melt-c 3.2s cubic-bezier(0.45, 0, 0.55, 1) infinite;
    }
    .melt-sheen {
      position: absolute;
      inset: -40%;
      background: linear-gradient(104deg, transparent 38%, rgba(255, 255, 255, 0.4) 50%, transparent 62%);
      will-change: transform;
      animation: melt-sweep 1.9s linear infinite;
    }
    @keyframes melt-a {
      0% {
        transform: translate3d(0, 0, 0) scale(1);
      }
      50% {
        transform: translate3d(26%, 34%, 0) scale(1.18);
      }
      100% {
        transform: translate3d(0, 0, 0) scale(1);
      }
    }
    @keyframes melt-b {
      0% {
        transform: translate3d(0, 0, 0) scale(1.1);
      }
      50% {
        transform: translate3d(-30%, -26%, 0) scale(0.92);
      }
      100% {
        transform: translate3d(0, 0, 0) scale(1.1);
      }
    }
    @keyframes melt-c {
      0% {
        transform: translate3d(-12%, 8%, 0) scale(0.9);
      }
      50% {
        transform: translate3d(18%, -14%, 0) scale(1.24);
      }
      100% {
        transform: translate3d(-12%, 8%, 0) scale(0.9);
      }
    }
    @keyframes melt-sweep {
      from {
        transform: translate3d(-34%, 0, 0);
      }
      to {
        transform: translate3d(34%, 0, 0);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .melt-blob,
      .melt-sheen {
        animation: none;
      }
    }
    .zoom {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .zoom-marks {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      padding-inline: 4px;
      color: var(--text-3);
    }
    .zoom-marks .mark {
      display: grid;
      place-items: center;
      transition: opacity 0.35s var(--ease);
    }
    .zoom-marks .mark.small svg {
      width: 14px;
      height: 14px;
      opacity: 0.55;
    }
    .zoom-marks .mark.large svg {
      width: 20px;
      height: 20px;
      opacity: 0.9;
    }
    .zoom app-liquid-range {
      --lr-width: 1000;
      width: 100%;
      min-width: 0;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      transition: opacity 0.28s var(--ease), transform 0.28s var(--ease);
    }
    .actions.gone {
      opacity: 0;
      transform: translateY(6px);
      pointer-events: none;
    }
    .viewport.fluid {
      width: min(100%, calc(50svh * var(--shot, 1)));
      margin-inline: auto;
    }
    @media (prefers-reduced-motion: reduce) {
      .actions {
        transition: none;
      }
    }
    @media (max-width: 480px) {
      .sheet {
        padding: 20px;
      }
    }
  `,
})
export class ImageCropper {
  private readonly hostRef = inject<ElementRef<HTMLElement & { showPopover?: () => void }>>(ElementRef);
  private readonly scrollLock = inject(ScrollLockService);

  constructor() {
    this.scrollLock.lock();
    inject(DestroyRef).onDestroy(() => this.scrollLock.unlock());
    afterNextRender(() => {
      try {
        this.hostRef.nativeElement.showPopover?.();
      } catch {
        /* sem popover: segue como overlay fixo */
      }
    });
  }
  readonly t = inject(I18nService).t;
  readonly file = input.required<File>();
  readonly aspect = input(1);
  readonly round = input(false);
  readonly cutout = input(false);
  readonly working = signal(false);
  readonly filtering = signal(false);
  readonly confirm = output<Blob>();
  readonly cancel = output<void>();

  private readonly motion = inject(MotionService);
  private readonly shotAspect = signal<number | null>(null);
  readonly fluid = computed(() => this.motion.compact() && !this.round());
  readonly shownAspect = computed(() => (this.fluid() ? (this.shotAspect() ?? this.aspect()) : this.aspect()));
  private filtered: Blob | null = null;
  private waveDone = false;

  readonly maxZoom = MAX_ZOOM;
  readonly src = computed(() => URL.createObjectURL(this.file()));
  readonly zoom = signal(1);
  readonly loaded = signal(false);

  private readonly viewportRef = viewChild<ElementRef<HTMLElement>>('viewport');
  private readonly imageRef = viewChild<ElementRef<HTMLImageElement>>('image');

  private readonly offset = signal({ x: 0, y: 0 });
  private base = 1;
  private from: { px: number; py: number; ox: number; oy: number } | null = null;

  readonly scale = computed(() => this.base * this.zoom());
  readonly x = computed(() => this.offset().x);
  readonly y = computed(() => this.offset().y);
  readonly transform = computed(() => `translate(-50%, -50%) translate(${this.x()}px, ${this.y()}px) scale(${this.scale()})`);

  ready(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (!img.naturalWidth || !img.naturalHeight) return;
    if (this.fluid()) this.shotAspect.set(img.naturalWidth / img.naturalHeight);
    requestAnimationFrame(() => this.fit(img));
  }

  private fit(img: HTMLImageElement): void {
    const box = this.viewportRef()?.nativeElement.getBoundingClientRect();
    if (!box) return;
    this.base = Math.max(1, box.height / (box.width * (img.naturalHeight / img.naturalWidth)));
    this.zoom.set(1);
    this.offset.set({ x: 0, y: 0 });
    this.loaded.set(true);
  }

  grab(event: PointerEvent): void {
    if (!this.loaded()) return;
    (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
    const current = this.offset();
    this.from = { px: event.clientX, py: event.clientY, ox: current.x, oy: current.y };
  }

  drag(event: PointerEvent): void {
    if (!this.from) return;
    this.offset.set(this.clamp(this.from.ox + event.clientX - this.from.px, this.from.oy + event.clientY - this.from.py));
  }

  release(event: PointerEvent): void {
    (event.target as HTMLElement).releasePointerCapture?.(event.pointerId);
    this.from = null;
  }

  wheel(event: WheelEvent): void {
    if (!this.loaded()) return;
    event.preventDefault();
    this.applyZoom(this.zoom() * (event.deltaY < 0 ? 1.08 : 1 / 1.08));
  }

  setZoomValue(value: number): void {
    this.applyZoom(value);
  }

  private applyZoom(next: number): void {
    this.zoom.set(Math.min(MAX_ZOOM, Math.max(1, next)));
    const current = this.offset();
    this.offset.set(this.clamp(current.x, current.y));
  }

  private bounds(): { bx: number; by: number } {
    const box = this.viewportRef()?.nativeElement.getBoundingClientRect();
    const img = this.imageRef()?.nativeElement;
    if (!box || !img) return { bx: 0, by: 0 };
    const drawnWidth = box.width * this.scale();
    const drawnHeight = box.width * (img.naturalHeight / img.naturalWidth) * this.scale();
    return { bx: Math.max(0, (drawnWidth - box.width) / 2), by: Math.max(0, (drawnHeight - box.height) / 2) };
  }

  private clamp(x: number, y: number): { x: number; y: number } {
    const { bx, by } = this.bounds();
    return { x: Math.min(bx, Math.max(-bx, x)), y: Math.min(by, Math.max(-by, y)) };
  }

  async apply(): Promise<void> {
    const box = this.viewportRef()?.nativeElement.getBoundingClientRect();
    const img = this.imageRef()?.nativeElement;
    if (!box || !img || this.working() || this.filtering()) return;

    const animated = this.fluid() && !this.cutout() && !this.motion.reducedMotion();
    if (animated) this.filtering.set(true);

    const pxPerSource = (box.width * this.scale()) / img.naturalWidth;
    const sw = box.width / pxPerSource;
    const sh = box.height / pxPerSource;
    const sx = img.naturalWidth / 2 - this.x() / pxPerSource - sw / 2;
    const sy = img.naturalHeight / 2 - this.y() / pxPerSource - sh / 2;

    const ratio = Math.min(1, MAX_OUTPUT / Math.max(sw, sh));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(sw * ratio);
    canvas.height = Math.round(sh * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      this.filtering.set(false);
      return;
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

    const cropped = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!cropped) {
      this.filtering.set(false);
      return;
    }

    if (!this.cutout()) {
      if (!animated) {
        this.confirm.emit(cropped);
        return;
      }
      this.filtered = cropped;
      this.settle();
      return;
    }

    this.working.set(true);
    const started = Date.now();
    let output = cropped;
    try {
      const result = await smartCutout(cropped);
      if (result.removed > 0.02 && result.removed < 0.96) output = result.blob;
    } catch {
      output = cropped;
    }
    const spent = Date.now() - started;
    if (spent < MIN_MELT_MS) await new Promise((resolve) => setTimeout(resolve, MIN_MELT_MS - spent));
    this.working.set(false);
    this.confirm.emit(output);
  }

  finishFilter(): void {
    this.waveDone = true;
    this.settle();
  }

  private settle(): void {
    const output = this.filtered;
    if (!this.waveDone || !output) return;
    this.filtered = null;
    this.waveDone = false;
    this.filtering.set(false);
    this.confirm.emit(output);
  }
}
