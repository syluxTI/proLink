import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input } from '@angular/core';
import { MotionService } from '../../core/motion/motion';

@Directive({
  selector: '[appReveal]',
})
export class RevealDirective {
  readonly revealChildren = input<string | null>(null, { alias: 'appReveal' });
  readonly revealDelay = input(0);
  readonly revealY = input(36);
  readonly revealStart = input('top 86%');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = inject(MotionService);
  private readonly destroyRef = inject(DestroyRef);
  private ctx?: gsap.Context;

  constructor() {
    afterNextRender(() => {
      const el = this.host.nativeElement;
      const selector = this.revealChildren();
      const targets: Element[] = selector ? Array.from(el.querySelectorAll(selector)) : [el];
      if (targets.length === 0) return;
      const gsap = this.motion.gsap;
      if (this.motion.reducedMotion()) {
        this.ctx = gsap.context(() => {
          gsap.set(targets, { opacity: 0 });
          gsap.to(targets, {
            opacity: 1,
            duration: 0.45,
            delay: this.revealDelay(),
            stagger: selector ? 0.05 : 0,
            ease: 'none',
            scrollTrigger: { trigger: el, start: this.revealStart(), once: true },
          });
        });
        return;
      }
      this.ctx = gsap.context(() => {
        gsap.set(targets, { opacity: 0, y: this.revealY() });
        gsap.to(targets, {
          opacity: 1,
          y: 0,
          duration: 1,
          delay: this.revealDelay(),
          stagger: selector ? 0.08 : 0,
          ease: 'power3.out',
          clearProps: 'transform',
          scrollTrigger: { trigger: el, start: this.revealStart(), once: true },
        });
      });
    });
    this.destroyRef.onDestroy(() => this.ctx?.revert());
  }
}
