import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';

const MAX_OUTPUT = 1600;
const MAX_ZOOM = 4;

@Component({
  selector: 'app-image-cropper',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:keydown.escape)': 'cancel.emit()' },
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
        [style.aspect-ratio]="aspect()"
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
      </div>

      <label class="zoom">
        <span class="sr-only">{{ t('cropper.zoom') }}</span>
        <input type="range" min="1" [max]="maxZoom" step="0.01" [value]="zoom()" (input)="setZoom($event)" />
      </label>

      <div class="actions">
        <button type="button" class="btn btn-ghost" (click)="cancel.emit()">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-primary" (click)="apply()" [disabled]="!loaded()">{{ t('cropper.apply') }}</button>
      </div>
    </section>
  `,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      z-index: 240;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .scrim {
      position: absolute;
      inset: 0;
      background: rgba(var(--shadow-rgb), var(--scrim-a));
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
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
      border: 1px solid var(--line);
      box-shadow: inset 0 1px 0 var(--film-edge), var(--shadow-l);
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
      border: 1px solid var(--line);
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
    .zoom input {
      width: 100%;
      accent-color: var(--text);
      background: transparent;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    @media (max-width: 480px) {
      .sheet {
        padding: 20px;
      }
    }
  `,
})
export class ImageCropper {
  readonly t = inject(I18nService).t;
  readonly file = input.required<File>();
  readonly aspect = input(1);
  readonly round = input(false);
  readonly confirm = output<Blob>();
  readonly cancel = output<void>();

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

  setZoom(event: Event): void {
    this.applyZoom(Number((event.target as HTMLInputElement).value));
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

  apply(): void {
    const box = this.viewportRef()?.nativeElement.getBoundingClientRect();
    const img = this.imageRef()?.nativeElement;
    if (!box || !img) return;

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
    if (!ctx) return;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (blob) this.confirm.emit(blob);
    }, 'image/png');
  }
}
