import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import type { LocaleCode } from '../../core/i18n/locales';

@Component({
  selector: 'app-locale-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.inline]': 'inline()',
    '(document:keydown.escape)': 'close()',
    '(document:click)': 'onDocumentClick($event)',
  },
  template: `
    <button
      type="button"
      class="trigger"
      [attr.aria-label]="i18n.t('locale.aria')"
      [attr.aria-expanded]="open()"
      aria-haspopup="menu"
      [title]="i18n.t('locale.label')"
      (click)="toggle($event)"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.5" />
        <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" fill="none" stroke="currentColor" stroke-width="1.5" />
      </svg>
      <span class="code">{{ shortCode() }}</span>
    </button>

    @if (open()) {
      <div class="menu" role="menu" [attr.aria-label]="i18n.t('locale.label')">
        <button type="button" class="option auto" role="menuitemradio" [attr.aria-checked]="isAutomatic()" (click)="pickAutomatic()">
          <span class="name">{{ i18n.t('locale.auto') }}</span>
          <span class="hint">{{ i18n.t('locale.autoHint') }}</span>
          @if (isAutomatic()) {
            <span class="tick" aria-hidden="true">✓</span>
          }
        </button>
        <span class="divider" aria-hidden="true"></span>
        @for (option of i18n.available; track option.code) {
          <button
            type="button"
            class="option"
            role="menuitemradio"
            [attr.aria-checked]="option.code === i18n.locale()"
            [attr.lang]="option.code"
            [dir]="option.dir"
            (click)="pick(option.code)"
          >
            <span class="name">{{ option.endonym }}</span>
            <span class="hint">{{ option.code }}</span>
            @if (option.code === i18n.locale()) {
              <span class="tick" aria-hidden="true">✓</span>
            }
          </button>
        }
        <span class="divider" aria-hidden="true"></span>
        <p class="region micro">
          {{ i18n.t('locale.regionLabel') }}: <strong>{{ regionLabel() }}</strong>
        </p>
      </div>
    }
  `,
  styles: `
    :host {
      position: fixed;
      top: calc(14px + var(--safe-top, 0px));
      inset-inline-start: calc(clamp(14px, 2.4vw, 26px) + 120px);
      z-index: 60;
      display: block;
    }
    :host(.inline) {
      position: relative;
      top: auto;
      inset-inline-start: auto;
      z-index: 2;
    }
    :host(.inline) .trigger {
      height: 34px;
      padding-inline: 14px;
      background: var(--page-surface, var(--glass));
      box-shadow: 0 0 0 1px var(--page-border, var(--line)), var(--edge-soft), none;
      color: var(--page-text-2, var(--text-2));
      
    }
    :host(.inline) .menu {
      top: auto;
      bottom: calc(100% + 8px);
      inset-inline-start: auto;
      inset-inline-end: 0;
    }
    .trigger {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      height: 47.6px;
      padding-inline: 14px;
      border-radius: var(--radius-pill);
      background: var(--glass);
      backdrop-filter: blur(26px) saturate(180%);
      -webkit-backdrop-filter: blur(26px) saturate(180%);
      box-shadow: var(--edge-soft), inset 0 1px 0 var(--film-edge), var(--shadow-s);
      
      color: var(--text-2);
      transition: color 0.35s var(--ease);
    }
    .trigger:hover {
      color: var(--text);
    }
    .trigger svg {
      width: 16px;
      height: 16px;
      display: block;
    }
    .code {
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .menu {
      position: absolute;
      top: calc(100% + 8px);
      inset-inline-start: 0;
      min-width: 252px;
      max-height: min(70vh, 460px);
      overflow-y: auto;
      padding: 8px;
      border-radius: var(--radius-m);
      background: rgba(var(--bg-rgb), 0.86);
      backdrop-filter: blur(26px) saturate(180%);
      -webkit-backdrop-filter: blur(26px) saturate(180%);
      box-shadow: var(--edge-soft), var(--shadow-m);
      
      animation: locale-in 0.3s var(--ease) both;
    }
    .option {
      position: relative;
      display: grid;
      grid-template-columns: 1fr auto;
      align-items: baseline;
      gap: 4px 10px;
      width: 100%;
      padding: 8px 10px;
      border-radius: var(--radius-s);
      text-align: start;
      color: var(--text-2);
      transition: background 0.3s var(--ease), color 0.3s var(--ease);
    }
    .option:hover {
      background: var(--surface-2);
      color: var(--text);
    }
    .option[aria-checked='true'] {
      color: var(--text);
    }
    .option.auto {
      grid-template-columns: 1fr auto;
    }
    .option .name {
      font-size: 13px;
    }
    .option .hint {
      grid-column: 1 / -1;
      font-size: 11px;
      color: var(--text-3);
    }
    .option .tick {
      position: absolute;
      inset-inline-end: 10px;
      top: 8px;
      font-size: 12px;
    }
    .divider {
      display: block;
      height: 1px;
      margin: 6px 10px;
      background: var(--line);
    }
    .region {
      padding: 2px 10px 4px;
      color: var(--text-3);
    }
    @keyframes locale-in {
      from {
        opacity: 0;
        transform: translateY(-6px) scale(0.98);
      }
      to {
        opacity: 1;
        transform: none;
      }
    }
    @media (max-width: 900px) {
      :host {
        top: 11px;
        inset-inline-start: 112px;
      }
      .trigger {
        height: 36px;
        padding-inline: 10px;
        gap: 5px;
      }
      .trigger svg {
        width: 14px;
        height: 14px;
      }
      .menu {
        min-width: 220px;
      }
    }
  `,
})
export class LocaleSwitch {
  readonly inline = input(false);
  readonly i18n = inject(I18nService);
  readonly open = signal(false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly shortCode = computed(() => this.i18n.definition().language.toUpperCase());
  readonly isAutomatic = computed(() => this.i18n.manualChoice() === null);
  readonly regionLabel = computed(() => {
    const detection = this.i18n.detection();
    const parts = [detection.city, detection.region, detection.country].filter((part): part is string => Boolean(part));
    return parts.length > 0 ? parts.join(' · ') : this.i18n.t('locale.regionUnknown');
  });

  toggle(event: Event): void {
    event.stopPropagation();
    this.open.update((value) => !value);
  }

  close(): void {
    this.open.set(false);
  }

  onDocumentClick(event: Event): void {
    if (!this.open()) return;
    const target = event.target as Node | null;
    if (target && this.host.nativeElement.contains(target)) return;
    this.close();
  }

  async pick(code: LocaleCode): Promise<void> {
    this.close();
    await this.i18n.use(code);
  }

  async pickAutomatic(): Promise<void> {
    this.close();
    await this.i18n.useAutomatic();
  }
}
