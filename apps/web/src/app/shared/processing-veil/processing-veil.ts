import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-processing-veil',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    <span class="veil"></span>
    <span class="blob one"></span>
    <span class="blob two"></span>
    <span class="blob three"></span>
    <span class="sheen"></span>
  `,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      z-index: 6;
      display: block;
      border-radius: inherit;
      overflow: hidden;
      pointer-events: none;
      isolation: isolate;
      animation: veil-in 0.32s ease both;
    }
    .veil {
      position: absolute;
      inset: 0;
      backdrop-filter: blur(7px) saturate(150%);
      -webkit-backdrop-filter: blur(7px) saturate(150%);
      background: rgba(var(--shadow-rgb), 0.12);
    }
    .blob {
      position: absolute;
      width: 72%;
      aspect-ratio: 1;
      border-radius: 50%;
      background: radial-gradient(circle at 34% 30%, rgba(255, 255, 255, 0.5) 0%, rgba(255, 255, 255, 0.14) 46%, transparent 68%);
      filter: blur(10px);
      will-change: transform;
      mix-blend-mode: screen;
    }
    .blob.one {
      top: -18%;
      left: -14%;
      animation: veil-a 3.6s cubic-bezier(0.45, 0, 0.55, 1) infinite;
    }
    .blob.two {
      bottom: -22%;
      right: -16%;
      width: 64%;
      animation: veil-b 4s cubic-bezier(0.45, 0, 0.55, 1) infinite;
    }
    .blob.three {
      top: 26%;
      left: 28%;
      width: 46%;
      animation: veil-c 3.2s cubic-bezier(0.45, 0, 0.55, 1) infinite;
    }
    .sheen {
      position: absolute;
      inset: -40%;
      background: linear-gradient(104deg, transparent 38%, rgba(255, 255, 255, 0.4) 50%, transparent 62%);
      will-change: transform;
      animation: veil-sweep 1.9s linear infinite;
    }
    @keyframes veil-in {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }
    @keyframes veil-a {
      0% {
        transform: translate3d(0, 0, 0) scale(1);
      }
      50% {
        transform: translate3d(26%, 34%, 0) scale(1.18);
      }
      100% {
        transform: translate3d(0, 0, 0) scale(1);
      }
    }
    @keyframes veil-b {
      0% {
        transform: translate3d(0, 0, 0) scale(1.1);
      }
      50% {
        transform: translate3d(-30%, -26%, 0) scale(0.92);
      }
      100% {
        transform: translate3d(0, 0, 0) scale(1.1);
      }
    }
    @keyframes veil-c {
      0% {
        transform: translate3d(-12%, 8%, 0) scale(0.9);
      }
      50% {
        transform: translate3d(18%, -14%, 0) scale(1.24);
      }
      100% {
        transform: translate3d(-12%, 8%, 0) scale(0.9);
      }
    }
    @keyframes veil-sweep {
      from {
        transform: translate3d(-34%, 0, 0);
      }
      to {
        transform: translate3d(34%, 0, 0);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      :host,
      .blob,
      .sheen {
        animation: none;
      }
    }
  `,
})
export class ProcessingVeil {}
