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
    '[style.--c1]': 'c1()',
    '[style.--c2]': 'c2()',
    '[style.--c3]': 'c3()',
    '[style.--angle]': 'resolved().angle + "deg"',
    '[class]': "'style-' + resolved().style.toLowerCase()",
    '[class.still]': 'still()',
  },
  template: `
    <div class="base"></div>
    <div class="l1"></div>
    <div class="l2"></div>
    <div class="l3"></div>

    @if (resolved().style === 'AURORA' && !still()) {
      @defer (on idle) {
        <app-aurora-scene [accent]="c1()" [intensity]="0.95" [interactive]="interactive()" />
      }
    }

    @if (resolved().style === 'IMAGE' && resolved().imageUrl; as image) {
      <img class="image" [src]="image" alt="" referrerpolicy="no-referrer" loading="lazy" />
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
      --noise: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
      --clouds: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300'%3E%3Cfilter id='c'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.014' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23c)'/%3E%3C/svg%3E");
    }

    .base,
    .l1,
    .l2,
    .l3 {
      position: absolute;
      inset: 0;
    }

    .base {
      background: var(--bg-base, #000);
    }

    .l1,
    .l2,
    .l3 {
      background: none;
    }

    .image {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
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
      background-image: var(--noise);
      mix-blend-mode: overlay;
    }

    :host(.style-solid) .base {
      background: var(--c1);
    }

    :host(.style-gradient) .base {
      background: linear-gradient(var(--angle), var(--c1), var(--c2), var(--c3));
    }
    :host(.style-gradient) .l1 {
      background: radial-gradient(120% 90% at 18% 8%, color-mix(in srgb, var(--c1) 70%, transparent) 0%, transparent 60%);
    }
    :host(.style-gradient) .l2 {
      background: radial-gradient(95% 80% at 88% 96%, color-mix(in srgb, var(--c2) 65%, transparent) 0%, transparent 62%);
    }

    :host(.style-mesh) .base {
      background: var(--c3);
    }
    :host(.style-mesh) .l1 {
      background:
        radial-gradient(60% 55% at 12% 18%, var(--c1) 0%, transparent 62%),
        radial-gradient(55% 50% at 86% 12%, var(--c2) 0%, transparent 58%),
        radial-gradient(70% 60% at 76% 84%, var(--c1) 0%, transparent 60%);
      filter: blur(14px) saturate(130%);
    }
    :host(.style-mesh) .l2 {
      background:
        radial-gradient(45% 40% at 40% 62%, color-mix(in srgb, var(--c2) 80%, transparent) 0%, transparent 60%),
        radial-gradient(38% 34% at 8% 88%, color-mix(in srgb, var(--c1) 70%, transparent) 0%, transparent 58%);
      filter: blur(26px);
      animation: churn 32s ease-in-out infinite alternate;
    }

    :host(.style-aurora) .base {
      background: var(--c3);
    }
    :host(.style-aurora) .l1,
    :host(.style-aurora) .l2 {
      width: 74%;
      aspect-ratio: 1;
      inset: auto;
      border-radius: 50%;
      filter: blur(90px);
      opacity: 0.55;
      animation: drift 18s ease-in-out infinite alternate;
    }
    :host(.style-aurora) .l1 {
      top: -20%;
      left: -15%;
      background: var(--c1);
    }
    :host(.style-aurora) .l2 {
      bottom: -25%;
      right: -15%;
      background: var(--c2);
      animation-delay: -9s;
    }

    :host(.style-duotone) .base {
      background: linear-gradient(var(--angle), var(--c1) 0%, var(--c2) 100%);
    }
    :host(.style-duotone) .l1 {
      background-image: radial-gradient(circle at center, var(--c3) 38%, transparent 39%);
      background-size: 13px 13px;
      mix-blend-mode: soft-light;
      opacity: 0.55;
    }
    :host(.style-duotone) .l2 {
      background: linear-gradient(180deg, transparent 45%, color-mix(in srgb, var(--c3) 60%, transparent) 100%);
    }

    :host(.style-bauhaus) .base {
      background: var(--c3);
    }
    :host(.style-bauhaus) .l1 {
      background:
        radial-gradient(circle at 78% 22%, var(--c1) 0 22%, transparent 22.5%),
        linear-gradient(0deg, var(--c2) 0 18%, transparent 18%);
    }
    :host(.style-bauhaus) .l2 {
      background:
        conic-gradient(from 180deg at 18% 74%, var(--c1) 0deg 90deg, transparent 90deg 360deg),
        linear-gradient(90deg, transparent 0 62%, color-mix(in srgb, var(--c2) 80%, transparent) 62% 66%, transparent 66%);
    }
    :host(.style-bauhaus) .l3 {
      background: linear-gradient(90deg, transparent 0 8%, var(--c1) 8% 11%, transparent 11%);
      opacity: 0.8;
    }

    :host(.style-memphis) .base {
      background: var(--c3);
    }
    :host(.style-memphis) .l1 {
      background-image:
        radial-gradient(circle at 20% 20%, var(--c1) 0 8%, transparent 9%),
        radial-gradient(circle at 70% 60%, var(--c2) 0 5%, transparent 6%);
      background-size: 120px 120px;
    }
    :host(.style-memphis) .l2 {
      background-image: repeating-linear-gradient(45deg, var(--c1) 0 4px, transparent 4px 12px);
      background-size: 74px 74px;
      background-position: 32px 18px;
      opacity: 0.55;
      mask-image: radial-gradient(circle at 70% 30%, #000 0 30%, transparent 62%);
    }
    :host(.style-memphis) .l3 {
      background-image: conic-gradient(from 45deg at 50% 50%, var(--c2) 0deg 90deg, transparent 90deg 360deg);
      background-size: 54px 54px;
      opacity: 0.4;
      mask-image: radial-gradient(circle at 22% 78%, #000 0 26%, transparent 58%);
    }

    :host(.style-grid) .base {
      background: var(--c3);
    }
    :host(.style-grid) .l1 {
      background-image:
        repeating-linear-gradient(0deg, color-mix(in srgb, var(--c1) 70%, transparent) 0 1px, transparent 1px 48px),
        repeating-linear-gradient(90deg, color-mix(in srgb, var(--c1) 70%, transparent) 0 1px, transparent 1px 48px);
      opacity: 0.5;
    }
    :host(.style-grid) .l2 {
      background-image:
        repeating-linear-gradient(0deg, color-mix(in srgb, var(--c2) 85%, transparent) 0 1px, transparent 1px 192px),
        repeating-linear-gradient(90deg, color-mix(in srgb, var(--c2) 85%, transparent) 0 1px, transparent 1px 192px);
      opacity: 0.75;
    }
    :host(.style-grid) .l3 {
      background: radial-gradient(120% 90% at 50% 40%, transparent 30%, color-mix(in srgb, var(--c3) 92%, transparent) 100%);
    }

    :host(.style-waves) .base {
      background: linear-gradient(var(--angle), var(--c3), color-mix(in srgb, var(--c3) 70%, var(--c2)));
    }
    :host(.style-waves) .l1,
    :host(.style-waves) .l2,
    :host(.style-waves) .l3 {
      inset: auto -30% -10%;
      height: 70%;
      border-radius: 46% 54% 42% 58% / 100% 100% 0 0;
    }
    :host(.style-waves) .l1 {
      background: color-mix(in srgb, var(--c1) 85%, transparent);
      opacity: 0.85;
      animation: swell 14s ease-in-out infinite alternate;
    }
    :host(.style-waves) .l2 {
      height: 54%;
      border-radius: 58% 42% 55% 45% / 100% 100% 0 0;
      background: color-mix(in srgb, var(--c2) 85%, transparent);
      animation: swell 11s ease-in-out infinite alternate-reverse;
    }
    :host(.style-waves) .l3 {
      height: 34%;
      border-radius: 40% 60% 48% 52% / 100% 100% 0 0;
      background: color-mix(in srgb, var(--c1) 60%, var(--c2));
      opacity: 0.9;
    }

    :host(.style-opart) .base {
      background: var(--c3);
    }
    :host(.style-opart) .l1 {
      background-image: repeating-linear-gradient(var(--angle), var(--c1) 0 10px, var(--c2) 10px 20px);
      mask-image: radial-gradient(circle at 50% 50%, #000 0 22%, transparent 24%, #000 34%, transparent 36%, #000 48%);
    }
    :host(.style-opart) .l2 {
      background-image: repeating-radial-gradient(circle at 50% 50%, var(--c1) 0 14px, var(--c3) 14px 28px);
      opacity: 0.55;
      mix-blend-mode: difference;
    }

    :host(.style-lowpoly) .base {
      background: var(--c3);
    }
    :host(.style-lowpoly) .l1 {
      background-image:
        conic-gradient(from 0deg at 0 0, var(--c1) 0deg 90deg, transparent 90deg 360deg),
        conic-gradient(from 180deg at 100% 100%, var(--c2) 0deg 90deg, transparent 90deg 360deg);
      background-size: 84px 84px;
      opacity: 0.85;
    }
    :host(.style-lowpoly) .l2 {
      background-image:
        conic-gradient(from 90deg at 100% 0, color-mix(in srgb, var(--c2) 70%, var(--c3)) 0deg 90deg, transparent 90deg),
        conic-gradient(from 270deg at 0 100%, color-mix(in srgb, var(--c1) 55%, var(--c3)) 0deg 90deg, transparent 90deg);
      background-size: 126px 126px;
      opacity: 0.7;
    }
    :host(.style-lowpoly) .l3 {
      background: linear-gradient(var(--angle), transparent 20%, color-mix(in srgb, var(--c3) 85%, transparent) 100%);
    }

    :host(.style-isometric) .base {
      background: var(--c3);
    }
    :host(.style-isometric) .l1 {
      background-image:
        linear-gradient(30deg, var(--c1) 12%, transparent 12.5% 87%, var(--c1) 87.5%),
        linear-gradient(150deg, var(--c1) 12%, transparent 12.5% 87%, var(--c1) 87.5%),
        linear-gradient(30deg, var(--c1) 12%, transparent 12.5% 87%, var(--c1) 87.5%),
        linear-gradient(150deg, var(--c1) 12%, transparent 12.5% 87%, var(--c1) 87.5%),
        linear-gradient(60deg, color-mix(in srgb, var(--c2) 70%, transparent) 25%, transparent 25.5% 75%, color-mix(in srgb, var(--c2) 70%, transparent) 75%);
      background-size: 80px 140px;
      background-position: 0 0, 0 0, 40px 70px, 40px 70px, 0 0;
      opacity: 0.55;
    }
    :host(.style-isometric) .l2 {
      background: radial-gradient(110% 80% at 50% 10%, color-mix(in srgb, var(--c2) 45%, transparent) 0%, transparent 65%);
    }

    :host(.style-glass) .base {
      background: linear-gradient(var(--angle), var(--c1), var(--c2) 55%, var(--c3));
    }
    :host(.style-glass) .l1 {
      background:
        radial-gradient(60% 50% at 22% 18%, color-mix(in srgb, var(--c2) 70%, transparent) 0%, transparent 60%),
        radial-gradient(55% 45% at 82% 78%, color-mix(in srgb, var(--c1) 70%, transparent) 0%, transparent 58%);
      filter: blur(28px);
    }
    :host(.style-glass) .l2 {
      inset: 12% 8%;
      border-radius: 36px;
      background: rgba(255, 255, 255, 0.16);
      box-shadow: var(--edge-soft), inset 0 1px 0 rgba(255, 255, 0.6), 0 30px 80px rgba(0, 0, 0.25);
      
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
    }
    :host(.style-glass) .l3 {
      inset: 26% 22% 42% 16%;
      border-radius: 28px;
      background: linear-gradient(130deg, rgba(255, 255, 255, 0.34), rgba(255, 255, 255, 0.05));
      box-shadow: var(--edge-soft);
    }

    :host(.style-clay) .base {
      background: color-mix(in srgb, var(--c3) 78%, #ffffff);
    }
    :host(.style-clay) .l1,
    :host(.style-clay) .l2,
    :host(.style-clay) .l3 {
      inset: auto;
      border-radius: 50%;
      box-shadow: inset 8px 10px 24px rgba(255, 255, 255, 0.55), inset -10px -14px 28px rgba(0, 0, 0, 0.16), 0 26px 50px rgba(0, 0, 0, 0.12);
    }
    :host(.style-clay) .l1 {
      width: 62%;
      aspect-ratio: 1;
      top: -12%;
      left: -8%;
      background: var(--c1);
    }
    :host(.style-clay) .l2 {
      width: 46%;
      aspect-ratio: 1;
      bottom: -10%;
      right: -6%;
      background: var(--c2);
    }
    :host(.style-clay) .l3 {
      width: 26%;
      aspect-ratio: 1;
      top: 46%;
      left: 54%;
      background: color-mix(in srgb, var(--c1) 55%, var(--c2));
    }

    :host(.style-cyberpunk) .base {
      background: linear-gradient(180deg, var(--c3) 0%, color-mix(in srgb, var(--c3) 55%, var(--c2)) 58%, var(--c3) 100%);
    }
    :host(.style-cyberpunk) .l1 {
      top: 52%;
      background-image:
        repeating-linear-gradient(90deg, color-mix(in srgb, var(--c1) 85%, transparent) 0 1px, transparent 1px 56px),
        repeating-linear-gradient(0deg, color-mix(in srgb, var(--c1) 85%, transparent) 0 1px, transparent 1px 40px);
      transform: perspective(300px) rotateX(62deg);
      transform-origin: top center;
      opacity: 0.8;
    }
    :host(.style-cyberpunk) .l2 {
      background: radial-gradient(60% 34% at 50% 52%, color-mix(in srgb, var(--c2) 85%, transparent) 0%, transparent 70%);
      filter: blur(22px);
    }
    :host(.style-cyberpunk) .l3 {
      background: linear-gradient(0deg, transparent 48%, color-mix(in srgb, var(--c1) 90%, transparent) 50%, transparent 52%);
      filter: blur(1px);
      opacity: 0.9;
    }

    :host(.style-kraft) .base {
      background: color-mix(in srgb, var(--c1) 82%, #c9a227);
    }
    :host(.style-kraft) .l1 {
      background-image: var(--clouds);
      background-size: 420px 420px;
      mix-blend-mode: multiply;
      opacity: 0.35;
    }
    :host(.style-kraft) .l2 {
      background-image:
        linear-gradient(118deg, rgba(255, 255, 255, 0.4) 0 2px, transparent 2px 180px),
        linear-gradient(-46deg, rgba(0, 0, 0, 0.16) 0 3px, transparent 3px 220px),
        linear-gradient(72deg, rgba(0, 0, 0, 0.12) 0 2px, transparent 2px 140px);
      opacity: 0.9;
    }
    :host(.style-kraft) .l3 {
      background: radial-gradient(130% 100% at 50% 50%, transparent 40%, color-mix(in srgb, var(--c3) 55%, transparent) 100%);
    }

    :host(.style-grain) .base {
      background: linear-gradient(var(--angle), var(--c1), var(--c2) 60%, var(--c3));
    }
    :host(.style-grain) .l1 {
      background-image: var(--noise);
      background-size: 180px 180px;
      opacity: 0.4;
      mix-blend-mode: overlay;
    }
    :host(.style-grain) .l2 {
      background-image: var(--clouds);
      background-size: 520px 520px;
      opacity: 0.18;
      mix-blend-mode: soft-light;
    }

    :host(.style-halftone) .base {
      background: var(--c3);
    }
    :host(.style-halftone) .l1 {
      background-image: radial-gradient(circle at center, var(--c1) 46%, transparent 48%);
      background-size: 16px 16px;
      mask-image: linear-gradient(var(--angle), #000 10%, transparent 85%);
    }
    :host(.style-halftone) .l2 {
      background-image: radial-gradient(circle at center, var(--c2) 36%, transparent 38%);
      background-size: 28px 28px;
      background-position: 8px 8px;
      mask-image: linear-gradient(var(--angle), transparent 25%, #000 100%);
      opacity: 0.85;
    }

    :host(.style-grunge) .base {
      background: linear-gradient(var(--angle), var(--c1), var(--c3));
    }
    :host(.style-grunge) .l1 {
      background-image: var(--clouds);
      background-size: 300px 300px;
      mix-blend-mode: multiply;
      opacity: 0.55;
    }
    :host(.style-grunge) .l2 {
      background-image: var(--noise);
      background-size: 90px 90px;
      mix-blend-mode: color-burn;
      opacity: 0.3;
    }
    :host(.style-grunge) .l3 {
      background:
        radial-gradient(40% 30% at 18% 24%, color-mix(in srgb, var(--c2) 70%, transparent) 0%, transparent 70%),
        radial-gradient(50% 40% at 82% 76%, color-mix(in srgb, var(--c2) 55%, transparent) 0%, transparent 72%);
      mix-blend-mode: overlay;
    }

    :host(.style-bokeh) .base {
      background: radial-gradient(120% 100% at 50% 120%, color-mix(in srgb, var(--c3) 70%, var(--c1)) 0%, var(--c3) 70%);
    }
    :host(.style-bokeh) .l1 {
      background-image:
        radial-gradient(circle at 18% 24%, color-mix(in srgb, var(--c1) 90%, transparent) 0 6%, transparent 7%),
        radial-gradient(circle at 72% 16%, color-mix(in srgb, var(--c2) 85%, transparent) 0 4%, transparent 5%),
        radial-gradient(circle at 44% 70%, color-mix(in srgb, var(--c1) 70%, transparent) 0 9%, transparent 10%);
      background-size: 320px 320px;
      filter: blur(12px);
      opacity: 0.8;
    }
    :host(.style-bokeh) .l2 {
      background-image:
        radial-gradient(circle at 60% 40%, color-mix(in srgb, var(--c2) 90%, transparent) 0 3%, transparent 4%),
        radial-gradient(circle at 24% 84%, color-mix(in srgb, var(--c1) 80%, transparent) 0 5%, transparent 6%);
      background-size: 180px 180px;
      filter: blur(5px);
      opacity: 0.7;
      animation: churn 40s linear infinite;
    }

    :host(.style-image) .base {
      background: var(--c1);
    }

    :host(.still) .l1,
    :host(.still) .l2,
    :host(.still) .l3 {
      animation: none !important;
    }

    @keyframes drift {
      from {
        transform: translate(0, 0) scale(1);
      }
      to {
        transform: translate(8%, 6%) scale(1.15);
      }
    }

    @keyframes churn {
      from {
        transform: translate3d(0, 0, 0) scale(1.02);
      }
      to {
        transform: translate3d(2.5%, -2%, 0) scale(1.1);
      }
    }

    @keyframes swell {
      from {
        transform: translate3d(0, 2%, 0) scaleY(1);
      }
      to {
        transform: translate3d(-3%, -1%, 0) scaleY(1.08);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .l1,
      .l2,
      .l3 {
        animation: none !important;
      }
    }
  `,
})
export class BioBackground {
  readonly background = input<PageBackground | null | undefined>(null);
  readonly accent = input('#0066FF');
  readonly interactive = input(true);
  readonly still = input(false);

  readonly resolved = computed<PageBackground>(() => this.background() ?? defaultBackground(this.accent()));
  readonly c1 = computed(() => this.resolved().colors[0] ?? this.accent());
  readonly c2 = computed(() => this.resolved().colors[1] ?? this.c1());
  readonly c3 = computed(() => this.resolved().colors[2] ?? this.c2());
  readonly base = computed(() => {
    const colors = this.resolved().colors;
    return colors[colors.length - 1] ?? '#000000';
  });
}
