import { DOCUMENT } from '@angular/common';
import { Injectable, effect, inject, signal } from '@angular/core';

const STORAGE_KEY = 'loopgate:accent';
const HEX = /^#[0-9a-f]{6}$/i;

@Injectable({ providedIn: 'root' })
export class BrandAccent {
  private readonly document = inject(DOCUMENT);
  private readonly color = signal<string | null>(this.restore());

  readonly value = this.color.asReadonly();

  constructor() {
    effect(() => this.paint(this.color()));
  }

  set(color: string | null | undefined): void {
    const clean = typeof color === 'string' && HEX.test(color.trim()) ? color.trim().toUpperCase() : null;
    if (!clean || clean === this.color()) return;
    this.color.set(clean);
    try {
      this.document.defaultView?.localStorage.setItem(STORAGE_KEY, clean);
    } catch {
      return;
    }
  }

  private restore(): string | null {
    try {
      const saved = this.document.defaultView?.localStorage.getItem(STORAGE_KEY) ?? '';
      return HEX.test(saved) ? saved.toUpperCase() : null;
    } catch {
      return null;
    }
  }

  private paint(color: string | null): void {
    const root = this.document.documentElement;
    if (!color) {
      root.style.removeProperty('--brand');
      return;
    }
    root.style.setProperty('--brand', color);
  }
}
