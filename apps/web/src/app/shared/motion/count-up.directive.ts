import { Directive, ElementRef, effect, inject, input, untracked } from '@angular/core';
import { animate } from 'animejs';
import { MotionService } from '../../core/motion/motion';

@Directive({
  selector: '[appCountUp]',
})
export class CountUpDirective {
  readonly value = input.required<number>({ alias: 'appCountUp' });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = inject(MotionService);
  private readonly state = { current: 0 };
  private readonly format = new Intl.NumberFormat('pt-BR');

  constructor() {
    effect(() => {
      const target = this.value();
      untracked(() => this.run(target));
    });
  }

  private run(target: number): void {
    const el = this.host.nativeElement;
    if (this.motion.reducedMotion()) {
      this.state.current = target;
      el.textContent = this.format.format(target);
      return;
    }
    animate(this.state, {
      current: target,
      duration: 1100,
      ease: 'outExpo',
      modifier: (v: number) => Math.round(v),
      onUpdate: () => {
        el.textContent = this.format.format(this.state.current);
      },
    });
  }
}
