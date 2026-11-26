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
      aspect-ratio: 9 / 19.2;
      border-radius: calc(var(--device-width) * 0.155);
      padding: calc(var(--device-width) * 0.028);
      background: linear-gradient(160deg, #3a3a3c 0%, #1c1c1e 40%, #0b0b0c 100%);
      box-shadow:
        inset 0 0 0 1.5px rgba(255, 255, 255, 0.12),
        0 40px 100px rgba(0, 0, 0, 0.32),
        0 10px 30px rgba(0, 0, 0, 0.18);
    }
    .viewport {
      position: relative;
      width: 100%;
      height: 100%;
      border-radius: calc(var(--device-width) * 0.13);
      overflow: hidden;
      background: #000;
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
      background: #2c2c2e;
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
