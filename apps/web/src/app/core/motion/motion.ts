import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Flip } from 'gsap/Flip';
import { ScrollSmoother } from 'gsap/ScrollSmoother';

let registered = false;

export function ensureGsap(): typeof gsap {
  if (!registered) {
    gsap.registerPlugin(ScrollTrigger, Flip, ScrollSmoother);
    gsap.defaults({ ease: 'power3.out', duration: 0.9 });
    registered = true;
  }
  return gsap;
}

@Injectable({ providedIn: 'root' })
export class MotionService {
  private readonly document = inject(DOCUMENT);
  private readonly reduced = signal(false);
  private readonly fine = signal(true);
  private readonly dark = signal(false);
  private readonly compactSignal = signal(false);
  private readonly coarse = signal(false);
  private readonly forced = signal(false);

  readonly reducedMotion = computed(() => this.reduced() && !this.forced());
  readonly finePointer = this.fine.asReadonly();
  readonly prefersDark = this.dark.asReadonly();
  readonly compact = this.compactSignal.asReadonly();
  readonly coarsePointer = this.coarse.asReadonly();

  constructor() {
    const view = this.document.defaultView;
    if (!view) return;
    const bind = (query: string, target: (v: boolean) => void) => {
      const mql = view.matchMedia(query);
      target(mql.matches);
      mql.addEventListener('change', (e) => target(e.matches));
    };
    bind('(prefers-reduced-motion: reduce)', (v) => this.reduced.set(v));
    bind('(pointer: fine)', (v) => this.fine.set(v));
    bind('(prefers-color-scheme: dark)', (v) => this.dark.set(v));
    bind('(max-width: 900px)', (v) => this.compactSignal.set(v));
    bind('(pointer: coarse)', (v) => this.coarse.set(v));
  }

  get gsap(): typeof gsap {
    return ensureGsap();
  }

  get scrollTrigger(): typeof ScrollTrigger {
    ensureGsap();
    return ScrollTrigger;
  }

  get flip(): typeof Flip {
    ensureGsap();
    return Flip;
  }

  get smoother(): typeof ScrollSmoother {
    ensureGsap();
    return ScrollSmoother;
  }

  forceMotion(on: boolean): void {
    this.forced.set(on);
    this.document.documentElement.classList.toggle('force-motion', on);
  }

  refresh(): void {
    requestAnimationFrame(() => this.scrollTrigger.refresh());
  }
}
