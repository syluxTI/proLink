import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-device-frame',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[style.--device-width.px]': 'width()',
  },
  template: `
    <div class="device">
      <span class="button power" aria-hidden="true"></span>
      <span class="button vol-up" aria-hidden="true"></span>
      <span class="button vol-down" aria-hidden="true"></span>
      <div class="viewport">
        <span class="island" aria-hidden="true"></span>
        <ng-content />
      </div>
    </div>
  `,
  styles: `
    :host {
      --device-width: 360px;
      display: block;
      width: var(--device-width);
      max-width: 100%;
    }
    .device {
      position: relative;
      aspect-ratio: var(--device-aspect, 9 / 19.2);
      border-radius: calc(var(--device-width) * 0.155);
      padding: calc(var(--device-width) * 0.028);
      background: linear-gradient(160deg, rgba(var(--fg-rgb), 0.22) 0%, rgba(var(--fg-rgb), 0.07) 40%, var(--accent-contrast) 100%);
      box-shadow:
        inset 0 0 0 1px rgba(var(--fg-rgb), 0.16),
        0 14px 34px rgba(0, 0, 0, 0.7),
        0 6px 15px rgba(0, 0, 0, 0.4);
    }
    .viewport {
      position: relative;
      width: 100%;
      height: var(--device-viewport-height, 100%);
      min-height: var(--device-viewport-min-height, 0);
      border-radius: calc(var(--device-width) * 0.13);
      overflow: hidden;
      background: var(--accent-contrast);
      box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.8);
    }
    .island {
      position: absolute;
      top: calc(var(--device-width) * 0.03);
      left: 50%;
      transform: translateX(-50%);
      width: calc(var(--device-width) * 0.3);
      height: calc(var(--device-width) * 0.085);
      border-radius: 999px;
      background: #000;
      z-index: 10;
      pointer-events: none;
    }
    .button {
      position: absolute;
      width: 3px;
      background: rgba(var(--fg-rgb), 0.16);
      border-radius: 2px;
    }
    .power {
      right: -3px;
      top: 22%;
      height: 14%;
    }
    .vol-up {
      left: -3px;
      top: 18%;
      height: 8%;
    }
    .vol-down {
      left: -3px;
      top: 28%;
      height: 8%;
    }
  `,
})
export class DeviceFrame {
  readonly width = input(360);
}
