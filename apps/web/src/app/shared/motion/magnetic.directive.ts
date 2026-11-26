import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input } from '@angular/core';
import { MotionService } from '../../core/motion/motion';

@Directive({
  selector: '[appMagnetic]',
  host: {
    '(pointermove)': 'onMove($event)',
    '(pointerleave)': 'onLeave()',
    '(pointerdown)': 'onDown()',
    '(pointerup)': 'onUp()',
  },
})
export class MagneticDirective {
  readonly magneticStrength = input(0.35);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = inject(MotionService);
  private readonly destroyRef = inject(DestroyRef);
  private x?: (value: number) => gsap.core.Tween;
  private y?: (value: number) => gsap.core.Tween;

  constructor() {
    afterNextRender(() => {
      const el = this.host.nativeElement;
      const gsap = this.motion.gsap;
      gsap.set(el, { willChange: 'transform' });
      this.x = gsap.quickTo(el, 'x', { duration: 0.6, ease: 'power3.out' });
      this.y = gsap.quickTo(el, 'y', { duration: 0.6, ease: 'power3.out' });
    });
    this.destroyRef.onDestroy(() => this.motion.gsap.killTweensOf(this.host.nativeElement));
  }

  onMove(event: PointerEvent): void {
    if (!this.x || !this.y || this.motion.reducedMotion() || !this.motion.finePointer()) return;
    const rect = this.host.nativeElement.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    const strength = this.magneticStrength();
    this.x(dx * strength);
    this.y(dy * strength);
  }

  onLeave(): void {
    if (!this.x || !this.y) return;
    this.motion.gsap.to(this.host.nativeElement, { x: 0, y: 0, scale: 1, duration: 0.9, ease: 'elastic.out(1, 0.45)' });
  }

  onDown(): void {
    this.motion.gsap.to(this.host.nativeElement, { scale: 0.94, duration: 0.15 });
  }

  onUp(): void {
    this.motion.gsap.to(this.host.nativeElement, { scale: 1, duration: 0.5, ease: 'elastic.out(1, 0.5)' });
  }
}
