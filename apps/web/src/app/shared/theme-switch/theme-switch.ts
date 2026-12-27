import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { ThemeService, type ThemeChoice } from '../../core/theme/theme';

interface Option {
  value: ThemeChoice;
  labelKey: string;
  path: string;
}

const OPTIONS: Option[] = [
  { value: 'system', labelKey: 'theme.system', path: 'M4 5.5h16v9.5H4zM9 19h6M12 15v4' },
  { value: 'dark', labelKey: 'theme.dark', path: 'M19 14.5A7.5 7.5 0 019.5 5a7.5 7.5 0 109.5 9.5z' },
  { value: 'light', labelKey: 'theme.light', path: 'M12 7.5a4.5 4.5 0 100 9 4.5 4.5 0 000-9zM12 2.5v2M12 19.5v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2.5 12h2M19.5 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4' },
];

@Component({
  selector: 'app-theme-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'group', '[attr.aria-label]': "t('theme.aria')" },
  template: `
    <div class="pill">
      <span class="slider" [style.--index]="index()" aria-hidden="true"></span>
      @for (option of options; track option.value) {
        <button
          type="button"
          [class.active]="theme.choice() === option.value"
          [attr.aria-pressed]="theme.choice() === option.value"
          [title]="t(option.labelKey)"
          (click)="theme.set(option.value)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path [attr.d]="option.path" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <span class="sr-only">{{ t(option.labelKey) }}</span>
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      position: fixed;
      top: calc(14px + var(--safe-top, 0px));
      inset-inline-start: clamp(14px, 2.4vw, 26px);
      z-index: 60;
      display: block;
    }
    .pill {
      position: relative;
      display: flex;
      align-items: center;
      gap: 2px;
      padding: 8.8px;
      border-radius: var(--radius-pill);
      background: var(--glass);
      backdrop-filter: blur(26px) saturate(180%);
      -webkit-backdrop-filter: blur(26px) saturate(180%);
      box-shadow: var(--edge-soft), inset 0 1px 0 var(--film-edge), var(--shadow-s);
      
    }
    .slider {
      position: absolute;
      top: 8.8px;
      inset-inline-start: 8.8px;
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: rgba(var(--fg-rgb), 0.1);
      transform: translateX(calc(var(--index) * 32px));
      transition: transform 0.45s var(--pe), background 0.35s var(--ease);
    }
    button {
      position: relative;
      width: 30px;
      height: 30px;
      display: grid;
      place-items: center;
      border-radius: 50%;
      color: var(--text-3);
      transition: color 0.35s var(--ease), transform 0.45s var(--ease);
    }
    button:hover {
      color: var(--text-2);
    }
    button.active {
      color: var(--text);
    }
    button:active {
      transform: scale(0.92);
    }
    svg {
      width: 15px;
      height: 15px;
      display: block;
    }
    @media (max-width: 900px) {
      :host {
        top: calc(11px + var(--safe-top, 0px));
        inset-inline-start: 10px;
      }
      .pill {
        padding: 5px;
      }
      .slider {
        top: 5px;
        inset-inline-start: 5px;
        width: 26px;
        height: 26px;
        transform: translateX(calc(var(--index) * 28px));
      }
      button {
        width: 26px;
        height: 26px;
      }
      svg {
        width: 14px;
        height: 14px;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .slider {
        transition: none;
      }
    }
  `,
})
export class ThemeSwitch {
  readonly theme = inject(ThemeService);
  readonly t = inject(I18nService).t;
  readonly options = OPTIONS;

  index(): number {
    return OPTIONS.findIndex((o) => o.value === this.theme.choice());
  }
}
