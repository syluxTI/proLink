import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Platform } from '../../core/api/api.types';
import { platformMeta } from '../../core/platforms/platforms';

@Component({
  selector: 'app-platform-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[style.--icon-size.px]': 'size()',
    '[style.--icon-radius]': 'radius()',
    '[style.background]': 'background()',
    '[class.flat]': 'flat()',
    '[attr.aria-label]': 'meta().name',
    role: 'img',
  },
  template: `
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path [attr.d]="meta().path" [attr.fill]="paint()" />
    </svg>
  `,
  styles: `
    :host {
      --icon-size: 56px;
      display: inline-grid;
      place-items: center;
      width: var(--icon-size);
      height: var(--icon-size);
      border-radius: var(--icon-radius, calc(var(--icon-size) * 0.235));
      flex: 0 0 auto;
    }
    :host.flat {
      box-shadow: none;
      border-radius: 0;
      background: transparent;
    }
    svg {
      width: 50%;
      height: 50%;
    }
  `,
})
export class PlatformIcon {
  readonly platform = input.required<Platform>();
  readonly size = input(56);
  readonly flat = input(false);
  readonly bg = input<string | null>(null);
  readonly fill = input<string | null>(null);
  readonly radius = input<string | null>(null);
  readonly meta = computed(() => platformMeta(this.platform()));
  readonly background = computed(() => this.bg() ?? (this.flat() ? null : this.meta().gradient));
  readonly paint = computed(() => this.fill() ?? (this.flat() ? this.meta().color : '#ffffff'));
}
