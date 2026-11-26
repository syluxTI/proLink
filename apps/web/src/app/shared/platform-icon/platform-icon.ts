import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Platform } from '../../core/api/api.types';
import { platformMeta } from '../../core/platforms/platforms';

@Component({
  selector: 'app-platform-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[style.--icon-size.px]': 'size()',
    '[style.background]': 'flat() ? null : meta().gradient',
    '[class.flat]': 'flat()',
    '[attr.aria-label]': 'meta().name',
    role: 'img',
  },
  template: `
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path [attr.d]="meta().path" [attr.fill]="flat() ? meta().color : '#ffffff'" />
    </svg>
  `,
  styles: `
    :host {
      --icon-size: 56px;
      display: inline-grid;
      place-items: center;
      width: var(--icon-size);
      height: var(--icon-size);
      border-radius: calc(var(--icon-size) * 0.235);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 1px 2px rgba(0, 0, 0, 0.12);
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
  readonly meta = computed(() => platformMeta(this.platform()));
}
