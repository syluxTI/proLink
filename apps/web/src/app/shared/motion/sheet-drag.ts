import { animate } from 'animejs';
import { SHEET_MS, sheetEase } from './sheet-anim';

export const DISMISS_RATIO = 0.28;
export const FLICK_VELOCITY = 0.55;

const RUBBER = 0.22;
const MIN_FLICK_PX = 6;
const INTERACTIVE = 'button, a, input, select, textarea, [contenteditable="true"]';
const GUARDED = 'input, select, textarea, canvas, [contenteditable="true"], [role="slider"], [popover], app-image-cropper, app-image-picker';
const ARM_THRESHOLD_PX = 8;
const AXIS_RATIO = 1.2;
const CLICK_GRACE_MS = 420;

export interface SheetDragOptions {
  sheet: () => HTMLElement | null;
  scrim: () => HTMLElement | null;
  close: () => void;
  reducedMotion?: () => boolean;
  duration?: number;
  anywhere?: boolean;
  onProgress?: (ratio: number) => void;
}

function scrollableAncestor(from: Element | null, stop: Element | null): Element | null {
  let node: Element | null = from;
  while (node && node !== stop) {
    const style = getComputedStyle(node);
    const scrolls = /(auto|scroll|overlay)/.test(`${style.overflowY}`);
    if (scrolls && node.scrollHeight > node.clientHeight + 1) return node;
    node = node.parentElement;
  }
  if (stop && stop.scrollHeight > stop.clientHeight + 1) return stop;
  return null;
}

export class SheetDrag {
  private readonly options: SheetDragOptions;
  private node: HTMLElement | null = null;
  private armed = false;
  private active = false;
  private startX = 0;
  private startY = 0;
  private lastY = 0;
  private lastAt = 0;
  private velocity = 0;
  private offset = 0;
  private height = 1;
  private draggedAt = 0;
  private watchdog: (() => void) | null = null;

  constructor(options: SheetDragOptions) {
    this.options = options;
  }

  get dragging(): boolean {
    return this.active;
  }

  swallowedClick(): boolean {
    if (this.draggedAt === 0) return false;
    const fresh = performance.now() - this.draggedAt < CLICK_GRACE_MS;
    this.draggedAt = 0;
    return fresh;
  }

  handleDown(event: PointerEvent): void {
    if (this.armed || this.active || event.button > 0) return;
    if (this.options.reducedMotion?.()) return;
    const origin = event.target as Element | null;
    if (origin?.closest?.(INTERACTIVE)) return;
    const sheet = this.options.sheet();
    if (!sheet) return;
    this.prime(sheet, event);
    this.engage(event);
  }

  down(event: PointerEvent): void {
    if (this.armed || this.active || event.button > 0) return;
    if (this.options.reducedMotion?.()) return;
    const origin = event.target as Element | null;
    if (!this.options.anywhere && origin?.closest?.(INTERACTIVE)) return;
    const sheet = this.options.sheet();
    if (!sheet) return;
    if (this.options.anywhere) {
      const guard = origin?.closest?.(GUARDED) ?? null;
      if (guard && sheet.contains(guard)) return;
    }

    this.prime(sheet, event);

    if (this.options.anywhere) this.watch();
    else this.engage(event);
  }

  private prime(sheet: HTMLElement, event: PointerEvent): void {
    this.node = sheet;
    this.armed = true;
    this.active = false;
    this.offset = 0;
    this.velocity = 0;
    this.startX = event.clientX;
    this.startY = event.clientY;
    this.lastY = event.clientY;
    this.lastAt = performance.now();
    this.height = Math.max(1, sheet.getBoundingClientRect().height);
  }

  private watch(): void {
    this.unwatch();
    const view = this.node?.ownerDocument?.defaultView;
    if (!view) return;
    const give = (): void => {
      if (this.armed && !this.active) this.disarm();
      this.unwatch();
    };
    view.addEventListener('pointerup', give);
    view.addEventListener('pointercancel', give);
    view.addEventListener('blur', give);
    this.watchdog = (): void => {
      view.removeEventListener('pointerup', give);
      view.removeEventListener('pointercancel', give);
      view.removeEventListener('blur', give);
    };
  }

  private unwatch(): void {
    this.watchdog?.();
    this.watchdog = null;
  }

  move(event: PointerEvent): void {
    if (!this.armed || !this.node) return;

    if (!this.active) {
      const dy = event.clientY - this.startY;
      const dx = event.clientX - this.startX;
      if (Math.abs(dy) < ARM_THRESHOLD_PX) return;
      if (dy <= 0 || Math.abs(dy) < Math.abs(dx) * AXIS_RATIO) {
        this.disarm();
        return;
      }
      const scroller = scrollableAncestor(event.target as Element | null, this.node);
      if (scroller && scroller.scrollTop > 0) {
        this.disarm();
        return;
      }
      this.engage(event);
      this.startY = event.clientY - ARM_THRESHOLD_PX;
    }

    const delta = event.clientY - this.startY;
    this.offset = delta > 0 ? delta : delta * RUBBER;

    const now = performance.now();
    const elapsed = now - this.lastAt;
    if (elapsed > 0) {
      this.velocity = (event.clientY - this.lastY) / elapsed;
      this.lastY = event.clientY;
      this.lastAt = now;
    }
    if (event.cancelable) event.preventDefault();
    this.paint();
  }

  up(event?: PointerEvent): void {
    this.unwatch();
    if (!this.armed) return;
    const wasActive = this.active;
    this.armed = false;
    this.active = false;
    const sheet = this.node;
    this.node = null;
    this.release(event);
    if (!sheet || !wasActive) return;

    sheet.style.transition = '';
    sheet.style.touchAction = '';
    const far = this.offset > this.height * DISMISS_RATIO;
    const flick = this.velocity > FLICK_VELOCITY && this.offset > MIN_FLICK_PX;
    if (this.offset > ARM_THRESHOLD_PX) this.draggedAt = performance.now();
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
    this.options.onProgress?.(0);
  }

  private engage(event: PointerEvent): void {
    this.active = true;
    if (this.node) {
      this.node.style.transition = 'none';
      this.node.style.touchAction = 'none';
    }
    const handle = event.currentTarget as (Element & { setPointerCapture?: (id: number) => void }) | null;
    try {
      handle?.setPointerCapture?.(event.pointerId);
    } catch {
      return;
    }
  }

  private disarm(): void {
    this.armed = false;
    this.active = false;
    this.node = null;
    this.unwatch();
  }

  private paint(): void {
    const sheet = this.node;
    if (!sheet) return;
    const ratio = this.offset / this.height;
    sheet.style.transform = `translateY(${(ratio * 100).toFixed(3)}%)`;
    const scrim = this.options.scrim();
    if (scrim) scrim.style.opacity = `${Math.max(0, 1 - Math.max(0, ratio)).toFixed(3)}`;
    this.options.onProgress?.(Math.max(0, Math.min(1, ratio)));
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
