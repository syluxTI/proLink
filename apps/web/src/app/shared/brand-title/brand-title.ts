import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { findTitlePreset } from '../../core/layout/title-presets';

@Component({
  selector: 'app-brand-title',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'cls()',
    '[style.--t-family]': 'preset().family === "mark" ? "var(--font-mark)" : "var(--font)"',
    '[style.--t-weight]': 'preset().weight',
    '[style.--t-scale]': 'preset().size',
    '[style.--t-track]': 'preset().tracking',
    '[style.--t-lead]': 'preset().leading',
    '[style.--t-transform]': 'preset().transform',
    '[style.--t-style]': 'preset().italic ? "italic" : "normal"',
    '[style.--t-color]': 'color()',
    '[style.--t-accent]': 'accent()',
    '[style.--t-base.px]': 'base()',
  },
  template: `{{ text() }}`,
})
export class BrandTitle {
  readonly text = input('');
  readonly presetId = input('pure-1');
  readonly color = input('#FFFFFF');
  readonly accent = input('#0066FF');
  readonly base = input(30);

  readonly preset = computed(() => findTitlePreset(this.presetId()));
  readonly cls = computed(() => `lg-title fx-${this.preset().fx}`);
}
