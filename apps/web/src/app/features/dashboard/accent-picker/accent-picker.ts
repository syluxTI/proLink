import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';

@Component({
  selector: 'app-accent-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="picker">
      <header class="picker-head">
        <p class="label">{{ t('dashboard.profile.accent') }}</p>
        <span class="note soft">{{ value().toUpperCase() }}</span>
      </header>

      <div class="rail" role="radiogroup" [attr.aria-label]="t('dashboard.profile.accent')">
        @for (color of colors(); track color) {
          <button
            type="button"
            class="ring"
            role="radio"
            [class.on]="selected() === color"
            [attr.aria-checked]="selected() === color"
            [attr.aria-label]="color"
            [title]="color"
            (click)="choose(color, $event)"
          >
            <span class="orb" [style.background]="color"></span>
          </button>
        }
        <label class="ring custom" [class.on]="isCustom()" [attr.aria-label]="t('dashboard.profile.customColor')" [title]="t('dashboard.profile.customColor')">
          <span class="orb" [style.background]="value()"></span>
          <span class="pen" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path d="M4 20h4l10.5-10.5a2.1 2.1 0 00-3-3L5 17v3z" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
            </svg>
          </span>
          <input type="color" [value]="value()" (input)="pick.emit($any($event.target).value.toUpperCase())" />
        </label>
      </div>
    </section>
  `,
  styleUrl: './accent-picker.scss',
})
export class AccentPicker {
  readonly value = input('#0066FF');
  readonly colors = input<string[]>([]);
  readonly pick = output<string>();

  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly selected = computed(() => this.value().toUpperCase());
  readonly isCustom = computed(() => !this.colors().some((color) => color.toUpperCase() === this.selected()));

  choose(color: string, event: MouseEvent): void {
    this.pick.emit(color);
    (event.currentTarget as HTMLElement | null)?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }
}
