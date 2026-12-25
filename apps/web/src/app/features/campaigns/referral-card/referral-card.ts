import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';

@Component({
  selector: 'app-referral-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ref-card liquid-glass">
      <header class="ref-head">
        <span class="ref-label">{{ label() }}</span>
        @if (hint()) {
          <span class="ref-hint">{{ hint() }}</span>
        }
      </header>

      <p class="ref-url" [class.empty]="!url()">{{ url() || '·' }}</p>

      <div class="ref-actions">
        <button type="button" class="btn btn-glass btn-sm" [disabled]="!url()" (click)="copy.emit()">
          {{ copied() ? t('common.copied') : t('common.copy') }}
        </button>
        @if (canShare()) {
          <button type="button" class="btn btn-primary btn-sm" [disabled]="!url()" (click)="share.emit()">{{ t('common.share') }}</button>
        }
      </div>
    </section>
  `,
  styles: [
    `
      :host {
        display: block;
      }

      .ref-card {
        --lg-blur: 16px;
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 20px;
        border-radius: 22px;
        box-shadow: var(--edge-soft);
      }

      .ref-head {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .ref-label {
        font-size: 11px;
        font-weight: 500;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: var(--text-2);
      }

      .ref-hint {
        font-size: 12.5px;
        line-height: 1.6;
        color: var(--text-2);
      }

      .ref-url {
        margin: 0;
        font-family: var(--font-mark);
        font-size: clamp(17px, 4.6vw, 22px);
        font-weight: 600;
        letter-spacing: -0.01em;
        line-height: 1.3;
        color: var(--text);
        word-break: break-all;
      }

      .ref-url.empty {
        color: var(--text-3);
      }

      .ref-actions {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }

      @media (max-width: 900px) {
        .ref-card {
          padding: 18px;
          gap: 12px;
        }

        .ref-actions {
          flex-wrap: nowrap;

          .btn {
            flex: 1;
          }
        }
      }
    `,
  ],
})
export class ReferralCard {
  readonly url = input('');
  readonly label = input('');
  readonly hint = input('');
  readonly canShare = input(false);
  readonly copied = input(false);

  readonly copy = output<void>();
  readonly share = output<void>();

  private readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;
}
