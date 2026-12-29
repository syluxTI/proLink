import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';

export const RECEDE_CLASS = 'page-recede';
export const RECEDE_DRAG_CLASS = 'recede-drag';
export const RECEDE_MS = 420;

export function recedeAmount(dragRatio: number): number {
  if (!(dragRatio > 0)) return 1;
  return Math.max(0, 1 - Math.min(1, dragRatio));
}

@Injectable({ providedIn: 'root' })
export class PageRecedeService {
  private readonly document = inject(DOCUMENT);
  private leaving: ReturnType<typeof setTimeout> | null = null;

  enter(): void {
    const root = this.document.documentElement;
    const view = this.document.defaultView;
    if (!view) return;
    this.cancelLeave();
    root.style.setProperty('--recede-y', `${Math.round(view.scrollY + view.innerHeight / 2)}px`);
    root.style.setProperty('--recede', '0');
    root.classList.add(RECEDE_CLASS);
    view.requestAnimationFrame(() => {
      if (root.classList.contains(RECEDE_CLASS) && !this.leaving) root.style.setProperty('--recede', '1');
    });
  }

  drag(ratio: number): void {
    const root = this.document.documentElement;
    if (!root.classList.contains(RECEDE_CLASS) || this.leaving) return;
    root.classList.toggle(RECEDE_DRAG_CLASS, ratio > 0);
    root.style.setProperty('--recede', recedeAmount(ratio).toFixed(3));
  }

  leave(instant = false): void {
    const root = this.document.documentElement;
    if (!root.classList.contains(RECEDE_CLASS)) return;
    this.cancelLeave();
    root.classList.remove(RECEDE_DRAG_CLASS);
    root.style.setProperty('--recede', '0');
    const clear = (): void => {
      this.leaving = null;
      root.classList.remove(RECEDE_CLASS);
      root.style.removeProperty('--recede');
      root.style.removeProperty('--recede-y');
    };
    if (instant) clear();
    else this.leaving = setTimeout(clear, RECEDE_MS);
  }

  private cancelLeave(): void {
    if (this.leaving) clearTimeout(this.leaving);
    this.leaving = null;
  }
}
