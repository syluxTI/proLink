import { DOCUMENT, Injectable, inject } from '@angular/core';

export const SCROLL_LOCK_CLASS = 'scroll-locked';

@Injectable({ providedIn: 'root' })
export class ScrollLockService {
  private readonly document = inject(DOCUMENT);
  private depth = 0;
  private offset = 0;

  get locked(): boolean {
    return this.depth > 0;
  }

  lock(): void {
    const body = this.document.body;
    const view = this.document.defaultView;
    if (!body || !view) return;
    this.depth += 1;
    if (this.depth > 1) return;
    this.offset = view.scrollY;
    body.style.top = `${-this.offset}px`;
    body.classList.add(SCROLL_LOCK_CLASS);
  }

  unlock(): void {
    if (this.depth === 0) return;
    this.depth -= 1;
    if (this.depth > 0) return;
    const body = this.document.body;
    const view = this.document.defaultView;
    if (!body || !view) return;
    body.classList.remove(SCROLL_LOCK_CLASS);
    body.style.top = '';
    view.scrollTo({ top: this.offset, behavior: 'instant' as ScrollBehavior });
  }

  reset(): void {
    if (this.depth === 0) return;
    this.depth = 1;
    this.unlock();
  }
}
