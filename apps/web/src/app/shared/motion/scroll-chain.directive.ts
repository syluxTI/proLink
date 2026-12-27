import { DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';
import { MotionService } from '../../core/motion/motion';

export function chains(delta: number, scrollTop: number, span: number): boolean {
  if (delta === 0) return false;
  if (span <= 1) return true;
  return delta > 0 ? scrollTop >= span - 1 : scrollTop <= 0;
}

@Directive({
  selector: '[appScrollChain]',
})
export class ScrollChainDirective {
  readonly outer = input<HTMLElement | null>(null, { alias: 'appScrollChain' });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = inject(MotionService);
  private readonly destroyRef = inject(DestroyRef);

  private lastY = 0;

  constructor() {
    const el = this.host.nativeElement;

    const start = (event: TouchEvent): void => {
      const touch = event.touches[0];
      if (!touch) return;
      this.lastY = touch.clientY;
    };

    const move = (event: TouchEvent): void => {
      if (!this.motion.compact()) return;
      const outer = this.outer();
      const touch = event.touches[0];
      if (!outer || !touch || event.touches.length > 1) return;

      const delta = this.lastY - touch.clientY;
      this.lastY = touch.clientY;
      if (delta === 0) return;

      if (!chains(delta, el.scrollTop, el.scrollHeight - el.clientHeight)) return;

      const before = outer.scrollTop;
      outer.scrollTop = before + delta;
      if (outer.scrollTop !== before && event.cancelable) event.preventDefault();
    };

    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });

    this.destroyRef.onDestroy(() => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
    });
  }
}
