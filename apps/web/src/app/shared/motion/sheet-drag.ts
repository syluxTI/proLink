import { animate } from 'animejs';
import { SHEET_MS, sheetEase } from './sheet-anim';

export const DISMISS_RATIO = 0.28;
export const FLICK_VELOCITY = 0.55;

const RUBBER = 0.22;
const MIN_FLICK_PX = 6;
const INTERACTIVE = 'button, a, input, select, textarea, [contenteditable="true"]';

export interface SheetDragOptions {
  sheet: () => HTMLElement | null;
  scrim: () => HTMLElement | null;
  close: () => void;
  reducedMotion?: () => boolean;
  duration?: number;
}

export class SheetDrag {
  private readonly options: SheetDragOptions;
  private node: HTMLElement | null = null;
  private active = false;
  private startY = 0;
  private lastY = 0;
  private lastAt = 0;
  private velocity = 0;
  private offset = 0;
  private height = 1;

  constructor(options: SheetDragOptions) {
    this.options = options;
  }

  down(event: PointerEvent): void {
    if (this.active || event.button > 0) return;
    if (this.options.reducedMotion?.()) return;
    const origin = event.target as Element | null;
    if (origin?.closest?.(INTERACTIVE)) return;
    const sheet = this.options.sheet();
    if (!sheet) return;

    this.node = sheet;
    this.active = true;
    this.offset = 0;
    this.velocity = 0;
    this.startY = event.clientY;
    this.lastY = event.clientY;
    this.lastAt = performance.now();
    this.height = Math.max(1, sheet.getBoundingClientRect().height);
    sheet.style.transition = 'none';

    const handle = event.currentTarget as (Element & { setPointerCapture?: (id: number) => void }) | null;
    try {
      handle?.setPointerCapture?.(event.pointerId);
    } catch {
      return;
    }
  }

  move(event: PointerEvent): void {
    if (!this.active || !this.node) return;
    const delta = event.clientY - this.startY;
    this.offset = delta > 0 ? delta : delta * RUBBER;

    const now = performance.now();
    const elapsed = now - this.lastAt;
    if (elapsed > 0) {
      this.velocity = (event.clientY - this.lastY) / elapsed;
      this.lastY = event.clientY;
      this.lastAt = now;
    }
    this.paint();
  }

  up(event?: PointerEvent): void {
    if (!this.active) return;
    this.active = false;
    const sheet = this.node;
    this.node = null;
    this.release(event);
    if (!sheet) return;

    sheet.style.transition = '';
    const far = this.offset > this.height * DISMISS_RATIO;
    const flick = this.velocity > FLICK_VELOCITY && this.offset > MIN_FLICK_PX;
    this.velocity = 0;

    if (far || flick) {
      this.options.close();
      return;
    }

    this.offset = 0;
    const ms = this.options.duration ?? SHEET_MS;
    animate(sheet, { translateY: '0%', duration: ms, ease: sheetEase });
    const scrim = this.options.scrim();
    if (scrim) animate(scrim, { opacity: 1, duration: ms, ease: 'outQuad' });
  }

  private paint(): void {
    const sheet = this.node;
    if (!sheet) return;
    const ratio = this.offset / this.height;
    sheet.style.transform = `translateY(${(ratio * 100).toFixed(3)}%)`;
    const scrim = this.options.scrim();
    if (scrim) scrim.style.opacity = `${Math.max(0, 1 - Math.max(0, ratio)).toFixed(3)}`;
  }

  private release(event?: PointerEvent): void {
    if (!event) return;
    const handle = event.currentTarget as
      | (Element & { hasPointerCapture?: (id: number) => boolean; releasePointerCapture?: (id: number) => void })
      | null;
    try {
      if (handle?.hasPointerCapture?.(event.pointerId)) handle.releasePointerCapture?.(event.pointerId);
    } catch {
      return;
    }
  }
}
