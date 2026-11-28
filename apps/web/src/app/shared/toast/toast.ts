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
        <div class="toast" [class]="toast.tone">{{ toast.message }}</div>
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
      padding: 12px 22px;
      border-radius: 999px;
      background: var(--text);
      color: var(--accent-contrast);
      font-size: 13px;
      font-weight: 500;
      box-shadow: 0 24px 70px rgba(var(--shadow-rgb), var(--shadow-a-065, 0.65));
      animation: toast-in 0.55s var(--ease) both;
      max-width: 100%;
      text-align: center;
    }
    .toast.success {
      background: var(--ok);
      color: var(--text);
    }
    .toast.error {
      background: var(--hot);
      color: var(--accent-contrast);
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
