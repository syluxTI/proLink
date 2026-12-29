import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, inject, input, output } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { ScrollLockService } from '../../../core/motion/scroll-lock';

@Component({
  selector: 'app-adult-gate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    popover: 'manual',
    '(keydown.escape)': 'deny.emit()',
  },
  template: `
    <div class="scrim" (click)="deny.emit()"></div>
    <div class="card liquid-glass rich" role="alertdialog" aria-modal="true" [attr.aria-label]="t('adult.title')">
      <span class="mark" aria-hidden="true">18</span>
      <h2>{{ t('adult.title') }}</h2>
      <p>{{ t('adult.text', { platform: platformName() }) }}</p>
      <div class="choices">
        <button type="button" class="btn btn-secondary" (click)="deny.emit()">{{ t('adult.deny') }}</button>
        <button type="button" class="btn btn-primary" [disabled]="busy()" (click)="confirm.emit()">
          {{ busy() ? t('common.saving') : t('adult.confirm') }}
        </button>
      </div>
      <span class="fine">{{ t('adult.fine') }}</span>
    </div>
  `,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      z-index: 260;
      width: 100%;
      max-width: 100%;
      height: 100%;
      max-height: 100%;
      margin: 0;
      padding: 20px;
      border: 0;
      overflow: visible;
      background: transparent;
      display: grid;
      place-items: center;
    }
    :host(:popover-open) {
      display: grid;
    }
    :host::backdrop {
      background: transparent;
    }
    .scrim {
      position: absolute;
      inset: 0;
      background: rgba(var(--shadow-rgb), var(--scrim-a));
      backdrop-filter: blur(22px) saturate(140%);
      -webkit-backdrop-filter: blur(22px) saturate(140%);
      animation: adult-fade 0.3s var(--ease) both;
    }
    .card {
      position: relative;
      z-index: 1;
      width: min(100%, 420px);
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 12px;
      padding: 26px 26px 22px;
      border-radius: var(--radius-xl);
      animation: adult-pop 0.42s var(--pe) both;
    }
    .mark {
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      border-radius: 999px;
      font-family: var(--font-mark);
      font-size: 15px;
      font-weight: 600;
      letter-spacing: 0.02em;
      color: #fff;
      background: var(--hot);
      box-shadow: var(--edge-soft);
    }
    h2 {
      font-size: 21px;
      font-weight: 300;
      letter-spacing: -0.03em;
    }
    p {
      font-size: 13.5px;
      line-height: 1.6;
      color: var(--text-2);
    }
    .choices {
      display: flex;
      align-self: stretch;
      gap: 9px;
      margin-top: 6px;

      .btn {
        flex: 1 1 auto;
        min-width: max-content;
        min-height: 46px;
      }
    }
    .fine {
      font-size: 11.5px;
      line-height: 1.5;
      color: var(--text-3);
    }
    @keyframes adult-fade {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }
    @keyframes adult-pop {
      from {
        opacity: 0;
        transform: translateY(14px) scale(0.94);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .scrim,
      .card {
        animation: none;
      }
    }
  `,
})
export class AdultGate {
  readonly platformName = input.required<string>();
  readonly busy = input(false);
  readonly confirm = output<void>();
  readonly deny = output<void>();

  private readonly host = inject<ElementRef<HTMLElement & { showPopover?: () => void }>>(ElementRef);
  private readonly scrollLock = inject(ScrollLockService);
  readonly t = inject(I18nService).t;

  constructor() {
    this.scrollLock.lock();
    inject(DestroyRef).onDestroy(() => this.scrollLock.unlock());
    afterNextRender(() => {
      try {
        this.host.nativeElement.showPopover?.();
      } catch {
        /* sem popover: segue como overlay fixo */
      }
    });
  }
}
