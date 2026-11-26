import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { PageBackground } from '../../core/api/trailer.types';
import { defaultBackground } from '../../core/api/trailer.types';
import { AuroraScene } from '../scene/aurora-scene';

@Component({
  selector: 'app-bio-background',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AuroraScene],
  host: {
    '[style.--bg-base]': 'base()',
    '[style.--bg-overlay]': 'resolved().overlay',
    '[class]': "'style-' + resolved().style.toLowerCase()",
  },
  template: `
    @switch (resolved().style) {
      @case ('AURORA') {
        <div class="base"></div>
        @defer (on idle) {
          <app-aurora-scene [accent]="resolved().colors[0] ?? accent()" [intensity]="0.95" [interactive]="interactive()" />
        }
      }
      @case ('GRADIENT') {
        <div class="base gradient" [style.background]="gradient()"></div>
        <div class="blob a" [style.background]="resolved().colors[1] ?? resolved().colors[0]"></div>
        <div class="blob b" [style.background]="resolved().colors[2] ?? resolved().colors[0]"></div>
      }
      @case ('SOLID') {
        <div class="base" [style.background]="resolved().colors[0]"></div>
      }
      @case ('IMAGE') {
        <div class="base" [style.background]="resolved().colors[0]"></div>
        @if (resolved().imageUrl; as image) {
          <img class="image" [src]="image" alt="" referrerpolicy="no-referrer" loading="lazy" />
        }
      }
    }
    <div class="overlay"></div>
    <div class="grain" aria-hidden="true"></div>
  `,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      display: block;
      overflow: hidden;
      pointer-events: none;
      isolation: isolate;
      background: var(--bg-base, #000);
    }
    .base {
      position: absolute;
      inset: 0;
      background: var(--bg-base, #000);
    }
    .image {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .blob {
      position: absolute;
      width: 70%;
      aspect-ratio: 1;
      border-radius: 50%;
      filter: blur(90px);
      opacity: 0.55;
      animation: drift 18s ease-in-out infinite alternate;
    }
    .blob.a {
      top: -20%;
      left: -15%;
    }
    .blob.b {
      bottom: -25%;
      right: -15%;
      animation-delay: -9s;
    }
    .overlay {
      position: absolute;
      inset: 0;
      background: linear-gradient(180deg, rgba(0, 0, 0, calc(var(--bg-overlay, 0.3) * 0.6)) 0%, rgba(0, 0, 0, var(--bg-overlay, 0.3)) 100%);
    }
    .grain {
      position: absolute;
      inset: 0;
      opacity: 0.06;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
      mix-blend-mode: overlay;
    }
    @keyframes drift {
      from {
        transform: translate(0, 0) scale(1);
      }
      to {
        transform: translate(8%, 6%) scale(1.15);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .blob {
        animation: none;
      }
    }
  `,
})
export class BioBackground {
  readonly background = input<PageBackground | null | undefined>(null);
  readonly accent = input('#0066FF');
  readonly interactive = input(true);

  readonly resolved = computed<PageBackground>(() => this.background() ?? defaultBackground(this.accent()));
  readonly base = computed(() => {
    const colors = this.resolved().colors;
    return colors[colors.length - 1] ?? '#000000';
  });
  readonly gradient = computed(() => {
    const { colors, angle } = this.resolved();
    const stops = colors.length === 1 ? [colors[0], colors[0]] : colors;
    return `linear-gradient(${angle}deg, ${stops.join(', ')})`;
  });
}
