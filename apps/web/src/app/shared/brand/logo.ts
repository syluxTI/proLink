import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[style.--logo-height.px]': 'height()',
    '[class.mark-only]': '!word()',
  },
  template: `
    <span class="mark" aria-hidden="true">
      <svg viewBox="0 0 30 28" fill="none">
        <path d="M5.2 2h5.1L6.1 26H1z" fill="currentColor" />
        <path d="M14.1 10.4h5.1l-2.7 15.6h-5.1z" fill="currentColor" />
        <path d="M23 2h5.1L23.9 26h-5.1z" fill="currentColor" />
      </svg>
    </span>
    @if (word()) {
      <span class="word">{{ label }}</span>
    }
  `,
  styles: `
    :host {
      --logo-height: 16px;
      display: inline-flex;
      align-items: center;
      gap: calc(var(--logo-height) * 0.52);
      color: var(--paper);
      line-height: 1;
    }
    .mark {
      display: block;
      height: var(--logo-height);
    }
    .mark svg {
      display: block;
      height: 100%;
      width: auto;
    }
    .word {
      font-family: var(--font-mark);
      font-weight: 600;
      font-size: calc(var(--logo-height) * 0.74);
      letter-spacing: 0.2em;
      text-transform: uppercase;
      padding-right: 0.2em;
      white-space: nowrap;
    }
  `,
})
export class Logo {
  readonly height = input<number | null>(null);
  readonly word = input(true);
  readonly label = 'LoopGate';
}
