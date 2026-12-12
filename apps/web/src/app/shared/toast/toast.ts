import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';

export interface Toast {
  id: number;
  message: string;
  tone: 'neutral' | 'success' | 'error';
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  private counter = 0;
  readonly items = signal<Toast[]>([]);

  show(message: string, tone: Toast['tone'] = 'neutral', duration = 2600): void {
    const id = ++this.counter;
    this.items.update((list) => [...list, { id, message, tone }]);
    setTimeout(() => this.items.update((list) => list.filter((t) => t.id !== id)), duration);
  }

  success(message: string): void {
    this.show(message, 'success');
  }

  error(message: string): void {
    this.show(message, 'error', 4000);
  }
}

@Component({
  selector: 'app-toasts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack" aria-live="polite" aria-atomic="false">
      @for (toast of toasts.items(); track toast.id) {
        <div class="toast" [class]="toast.tone" [class.liquid-glass]="toast.tone === 'success'">
          @if (toast.tone === 'success') {
            <span class="tick" aria-hidden="true">
              <svg viewBox="0 0 24 24" focusable="false"><path d="M5 13l4.5 4.5L19 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </span>
          }
          <span class="label">{{ toast.message }}</span>
        </div>
      }
    </div>
  `,
  styles: `
    .stack {
      position: fixed;
      left: 50%;
      bottom: var(--toast-offset, max(24px, env(safe-area-inset-bottom)));
      transform: translateX(-50%);
      display: flex;
      flex-direction: column;
      gap: 8px;
      z-index: 1000;
      pointer-events: none;
      width: min(420px, calc(100% - 32px));
      align-items: center;
    }
    .toast {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 12px 22px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 500;
      animation: toast-in 0.55s var(--ease) both;
      max-width: 100%;
      text-align: center;
    }
    .toast .label {
      min-width: 0;
    }
    .toast.neutral {
      background: var(--text);
      color: var(--accent-contrast);
      box-shadow: 0 24px 70px rgba(var(--shadow-rgb), var(--shadow-a-065, 0.65));
    }
    .toast.success {
      color: var(--text);
      --lg-blur: 22px;
      text-shadow: 0 1px 0 rgba(var(--bg-rgb), 0.4);
    }
    .toast.success .tick {
      display: inline-grid;
      place-items: center;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      border: 1px solid rgba(var(--fg-rgb), 0.3);
      flex: 0 0 auto;
    }
    .toast.success .tick svg {
      width: 11px;
      height: 11px;
    }
    .toast.error {
      background: var(--hot);
      color: var(--accent-contrast);
      box-shadow: 0 24px 70px rgba(var(--shadow-rgb), var(--shadow-a-065, 0.65));
    }
    @keyframes toast-in {
      from {
        opacity: 0;
        transform: translateY(12px) scale(0.96);
      }
      to {
        opacity: 1;
        transform: none;
      }
    }
  `,
})
export class Toasts {
  readonly toasts = inject(ToastService);
}
