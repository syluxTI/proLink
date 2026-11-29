import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-texture',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="vignette"></span>
    <span class="grain"></span>
  `,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      z-index: 90;
      pointer-events: none;
      display: block;
    }
    .vignette,
    .grain {
      position: absolute;
      display: block;
    }
    .vignette {
      inset: 0;
      background: radial-gradient(130% 115% at 50% 48%, transparent 34%, rgba(var(--shadow-rgb), var(--vignette-a, 0.5)) 100%);
    }
    .grain {
      inset: -8%;
      opacity: calc(var(--grain-a, 0.2) * 0.55);
      will-change: transform;
      contain: strict;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='180' height='180' filter='url(%23n)'/%3E%3C/svg%3E");
      animation: grain-shift 1.1s steps(4) infinite;
    }
    @keyframes grain-shift {
      0% {
        transform: translate3d(0, 0, 0);
      }
      25% {
        transform: translate3d(-2%, 1.5%, 0);
      }
      50% {
        transform: translate3d(1.5%, -2%, 0);
      }
      75% {
        transform: translate3d(-1%, -1%, 0);
      }
      100% {
        transform: translate3d(0, 0, 0);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .grain {
        animation: none;
      }
    }
  `,
})
export class Texture {}
