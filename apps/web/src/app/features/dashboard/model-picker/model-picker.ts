import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { PAGE_PRESETS, type PagePreset } from '../../../core/layout/page-presets';
import { PremiumGate } from '../../../shared/premium-gate/premium-gate';

@Component({
  selector: 'app-model-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PremiumGate],
  template: `
    <app-premium-gate capability="VISUAL_EDITING">
      <section class="picker">
        <header class="picker-head">
          <p class="label">{{ t('layout.models.pickTitle') }}</p>
          @if (activeLabel(); as atual) {
          <span class="note soft">{{ atual }}</span>
          }
        </header>

        <div class="rail" #rail role="radiogroup" [attr.aria-label]="t('layout.models.railAria')">
          @for (model of models; track model.id) {
            <button
              type="button"
              class="ring"
              [class.on]="active() === model.id"
              [title]="model.label"
              [attr.aria-label]="model.label"
              role="radio"
              [attr.aria-checked]="active() === model.id"
              (click)="choose(model, $event)"
            >
              <span class="orb" [style.background]="swatch(model)"></span>
            </button>
          }
        </div>
      </section>
    </app-premium-gate>
  `,
  styleUrl: './model-picker.scss',
})
export class ModelPicker {
  readonly accent = input('#0066FF');
  readonly displayName = input('');
  readonly active = input<string | null>(null);
  readonly pick = output<PagePreset>();

  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly models = PAGE_PRESETS;
  readonly activeLabel = computed(() => this.models.find((model) => model.id === this.active())?.label ?? null);

  swatch(model: PagePreset): string {
    const [a, b = a, c = b] = model.background.colors;
    return `conic-gradient(from 140deg, ${a} 0deg 150deg, ${b} 150deg 265deg, ${c} 265deg 360deg)`;
  }

  choose(model: PagePreset, event: MouseEvent): void {
    this.pick.emit(model);
    (event.currentTarget as HTMLElement | null)?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }
}
