import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input } from '@angular/core';
import { MotionService } from '../../core/motion/motion';

@Directive({
  selector: '[appTilt]',
  host: {
    '(pointermove)': 'onMove($event)',
    '(pointerleave)': 'onLeave()',
  },
})
export class TiltDirective {
  readonly tiltMax = input(10);
  readonly tiltFloat = input(true);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = inject(MotionService);
  private readonly destroyRef = inject(DestroyRef);
  private rx?: (value: number) => gsap.core.Tween;
  private ry?: (value: number) => gsap.core.Tween;
  private floatTween?: gsap.core.Tween;
  private rect: DOMRect | null = null;

  constructor() {
    afterNextRender(() => {
      const el = this.host.nativeElement;
      const gsap = this.motion.gsap;
      gsap.set(el, { transformPerspective: 1400, transformStyle: 'preserve-3d', willChange: 'transform' });
      this.rx = gsap.quickTo(el, 'rotationX', { duration: 0.8, ease: 'power3.out' });
      this.ry = gsap.quickTo(el, 'rotationY', { duration: 0.8, ease: 'power3.out' });
      if (this.tiltFloat() && !this.motion.reducedMotion()) {
        this.floatTween = gsap.to(el, { y: -10, duration: 3.2, ease: 'sine.inOut', yoyo: true, repeat: -1 });
      }
    });
    this.destroyRef.onDestroy(() => {
      this.floatTween?.kill();
      this.motion.gsap.killTweensOf(this.host.nativeElement);
    });
  }

  onMove(event: PointerEvent): void {
    if (!this.rx || !this.ry || this.motion.reducedMotion() || !this.motion.finePointer()) return;
    this.rect ??= this.host.nativeElement.getBoundingClientRect();
    const px = (event.clientX - this.rect.left) / this.rect.width - 0.5;
    const py = (event.clientY - this.rect.top) / this.rect.height - 0.5;
    const max = this.tiltMax();
    this.ry(px * max * 2);
    this.rx(-py * max * 2);
  }

  onLeave(): void {
    this.rect = null;
    this.rx?.(0);
    this.ry?.(0);
  }
}
