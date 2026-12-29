import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, input, output, signal } from '@angular/core';
import { MotionService } from '../../core/motion/motion';

const GRAD = [
  [1, 1, 0],
  [-1, 1, 0],
  [1, -1, 0],
  [-1, -1, 0],
  [1, 0, 1],
  [-1, 0, 1],
  [1, 0, -1],
  [-1, 0, -1],
  [0, 1, 1],
  [0, -1, 1],
  [0, 1, -1],
  [0, -1, -1],
];

class Simplex {
  private readonly perm = new Uint8Array(512);

  constructor(seed: number) {
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    let n = 256;
    let s = Math.floor(seed * 2147483647) || 1337;
    while (n > 1) {
      s = (s * 16807) % 2147483647;
      const k = s % n;
      n--;
      const swap = p[n];
      p[n] = p[k];
      p[k] = swap;
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }

  noise(xin: number, yin: number, zin: number): number {
    const F3 = 1 / 3;
    const G3 = 1 / 6;
    const s = (xin + yin + zin) * F3;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const k = Math.floor(zin + s);
    const t = (i + j + k) * G3;
    const x0 = xin - (i - t);
    const y0 = yin - (j - t);
    const z0 = zin - (k - t);

    let i1 = 0;
    let j1 = 0;
    let k1 = 0;
    let i2 = 0;
    let j2 = 0;
    let k2 = 0;
    if (x0 >= y0) {
      if (y0 >= z0) {
        i1 = 1;
        i2 = 1;
        j2 = 1;
      } else if (x0 >= z0) {
        i1 = 1;
        i2 = 1;
        k2 = 1;
      } else {
        k1 = 1;
        i2 = 1;
        k2 = 1;
      }
    } else {
      if (y0 < z0) {
        k1 = 1;
        j2 = 1;
        k2 = 1;
      } else if (x0 < z0) {
        j1 = 1;
        j2 = 1;
        k2 = 1;
      } else {
        j1 = 1;
        i2 = 1;
        j2 = 1;
      }
    }

    const corners: [number, number, number, number][] = [
      [x0, y0, z0, 0],
      [x0 - i1 + G3, y0 - j1 + G3, z0 - k1 + G3, 1],
      [x0 - i2 + 2 * G3, y0 - j2 + 2 * G3, z0 - k2 + 2 * G3, 2],
      [x0 - 1 + 3 * G3, y0 - 1 + 3 * G3, z0 - 1 + 3 * G3, 3],
    ];
    const ii = i & 255;
    const jj = j & 255;
    const kk = k & 255;
    const offsets = [
      [0, 0, 0],
      [i1, j1, k1],
      [i2, j2, k2],
      [1, 1, 1],
    ];

    let total = 0;
    for (let c = 0; c < 4; c++) {
      const [x, y, z] = corners[c];
      let tc = 0.6 - x * x - y * y - z * z;
      if (tc < 0) continue;
      const [ox, oy, oz] = offsets[c];
      const gi = this.perm[ii + ox + this.perm[jj + oy + this.perm[kk + oz]]] % 12;
      const g = GRAD[gi];
      tc *= tc;
      total += tc * tc * (g[0] * x + g[1] * y + g[2] * z);
    }
    return 32 * total;
  }
}

function phosphor(r: number, g: number, b: number): HTMLCanvasElement {
  const size = 48;
  const half = size / 2;
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const ctx = sprite.getContext('2d');
  if (!ctx) return sprite;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 1)`);
  grad.addColorStop(0.46, `rgba(${r}, ${g}, ${b}, 0.88)`);
  grad.addColorStop(0.76, `rgba(${r}, ${g}, ${b}, 0.28)`);
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return sprite;
}

@Component({
  selector: 'app-gemini-filter',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<canvas #canvas [class.out]="fading()"></canvas>`,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      z-index: 2;
      display: block;
      border-radius: inherit;
      overflow: hidden;
      pointer-events: none;
      backdrop-filter: blur(1.5px) saturate(120%);
      -webkit-backdrop-filter: blur(1.5px) saturate(120%);
      animation: gemini-filter-in 0.26s ease both;
    }
    canvas {
      display: block;
      width: 100%;
      height: 100%;
      mix-blend-mode: screen;
      filter: blur(0.45px) contrast(1.06) saturate(1.18);
      transition: opacity 0.32s ease;
    }
    canvas.out {
      opacity: 0;
    }
    @keyframes gemini-filter-in {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      :host {
        animation: none;
      }
    }
  `,
})
export class GeminiFilter {
  readonly duration = input(1700);
  readonly done = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = inject(MotionService);
  readonly fading = signal(false);

  private readonly simplex = new Simplex(42);
  private readonly sprites = [phosphor(255, 36, 98), phosphor(32, 255, 118), phosphor(118, 72, 255)];
  private frame = 0;
  private stopped = false;
  private fadeTimer: ReturnType<typeof setTimeout> | null = null;
  private reducedTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    afterNextRender(() => this.start());
  }

  private start(): void {
    if (this.stopped) return;
    const canvas = this.host.nativeElement.querySelector('canvas');
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) {
      this.emitDone();
      return;
    }

    const box = this.host.nativeElement.getBoundingClientRect();
    const width = Math.max(1, Math.round(box.width));
    const height = Math.max(1, Math.round(box.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const veil = document.createElement('canvas');
    veil.width = Math.max(24, Math.ceil(width / 16));
    veil.height = Math.max(18, Math.ceil(height / 16));
    const veilCtx = veil.getContext('2d');

    const total = this.duration();
    const started = performance.now();
    const spacing = Math.max(8, Math.round(Math.min(width, height) / 22));

    const tick = (now: number): void => {
      if (this.stopped) return;
      const progress = Math.min(1, (now - started) / total);
      const time = ((now - started) / 1000) * 0.9;
      const swell = Math.min(1, progress / 0.18);

      ctx.clearRect(0, 0, width, height);
      this.paintVeil(ctx, veilCtx, veil, width, height, time, swell);
      this.paintLattice(ctx, width, height, time, spacing, swell);

      if (progress >= 1) {
        this.fading.set(true);
        this.fadeTimer = setTimeout(() => this.emitDone(), 320);
        return;
      }
      this.frame = requestAnimationFrame(tick);
    };

    if (this.motion.reducedMotion()) {
      this.reducedTimer = setTimeout(() => this.emitDone(), 240);
      return;
    }
    this.frame = requestAnimationFrame(tick);
  }

  private field(nx: number, ny: number, time: number) {
    const warpX = this.simplex.noise(nx * 1.15 + time * 0.22, ny * 1.15 - time * 0.18, time * 0.15) * 0.48;
    const warpY = this.simplex.noise(nx * 1.15 - time * 0.16 + 13.7, ny * 1.15 + time * 0.24, time * 0.15 + 5.2) * 0.48;
    const wx = nx + warpX;
    const wy = ny + warpY;
    const fold = Math.sin(wx * 3.1 + wy * 2.4 - time * 0.95);
    const wave = this.simplex.noise(wx * 1.65 - time * 0.28, wy * 1.65 + time * 0.22, time * 0.18);
    const combined = fold * 0.56 + wave * 0.44;
    const normalized = Math.max(0, Math.min(1, (combined + 0.85) / 1.7));
    const luminance = normalized * normalized * (3 - 2 * normalized);
    const converge = this.simplex.noise(wx * 1.85 + 7.1, wy * 1.85 - time * 0.25, time * 0.22);
    return {
      luminance,
      warpX,
      warpY,
      spread: Math.max(0.08, Math.min(1.35, 0.68 + converge * 0.65)),
      irid: wx * 4.2 - wy * 3.4 + wave * 2.8 + time * 0.75,
    };
  }

  private paintVeil(
    ctx: CanvasRenderingContext2D,
    veilCtx: CanvasRenderingContext2D | null,
    veil: HTMLCanvasElement,
    width: number,
    height: number,
    time: number,
    swell: number,
  ): void {
    if (!veilCtx) return;
    const image = veilCtx.createImageData(veil.width, veil.height);
    const data = image.data;
    const minDim = Math.min(width, height) || 1;

    for (let py = 0; py < veil.height; py++) {
      const ny = (py / veil.height) * (height / minDim);
      for (let px = 0; px < veil.width; px++) {
        const nx = (px / veil.width) * (width / minDim);
        const { luminance } = this.field(nx, ny, time);
        const intensity = Math.pow(luminance, 1.3);
        const idx = (py * veil.width + px) * 4;
        data[idx] = 18 + intensity * 58;
        data[idx + 1] = 18 + intensity * 57;
        data[idx + 2] = 22 + intensity * 64;
        data[idx + 3] = Math.round((54 + intensity * 118) * swell);
      }
    }

    veilCtx.putImageData(image, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(veil, 0, 0, width, height);
  }

  private paintLattice(ctx: CanvasRenderingContext2D, width: number, height: number, time: number, spacing: number, swell: number): void {
    const minDim = Math.min(width, height) || 1;
    const angle = 0.49;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const diag = Math.hypot(width, height);
    const cols = Math.ceil(diag / spacing) + 4;
    const rows = Math.ceil(diag / (spacing * 0.866)) + 4;
    const cx = width * 0.5;
    const cy = height * 0.5;

    ctx.globalCompositeOperation = 'screen';

    for (let row = -rows / 2; row <= rows / 2; row++) {
      const shift = (Math.round(row) & 1) !== 0 ? spacing * 0.5 : 0;
      const ly = row * spacing * 0.866;

      for (let col = -cols / 2; col <= cols / 2; col++) {
        const lx = col * spacing + shift;
        const baseX = cx + lx * cosA - ly * sinA;
        const baseY = cy + lx * sinA + ly * cosA;
        if (baseX < -24 || baseX > width + 24 || baseY < -24 || baseY > height + 24) continue;

        const { luminance, warpX, warpY, spread, irid } = this.field(baseX / minDim, baseY / minDim, time);
        if (luminance < 0.05) continue;

        const px = baseX + warpX * spacing * 1.15;
        const py = baseY + warpY * spacing * 1.15;
        const pull = 1 - Math.pow(luminance, 2.2) * 0.58;
        const split = 2.6 * spread * pull;
        const size = spacing * (0.44 + luminance * 0.24) * (1 + (1 - pull) * 0.32);
        const half = size * 0.5;
        const alpha = Math.pow(luminance, 0.82) * 0.82 * swell;
        const offsets = [
          [-split * 0.52, -split * 0.58],
          [split * 0.68, -split * 0.05],
          [-split * 0.22, split * 0.62],
        ];

        for (let s = 0; s < 3; s++) {
          ctx.globalAlpha = Math.min(1, alpha * (0.72 + 0.34 * Math.sin(irid + s * 2.094)));
          ctx.drawImage(this.sprites[s], px + offsets[s][0] - half, py + offsets[s][1] - half, size, size);
        }
      }
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  private emitDone(): void {
    if (this.stopped) return;
    this.done.emit();
  }

  ngOnDestroy(): void {
    this.stopped = true;
    cancelAnimationFrame(this.frame);
    if (this.fadeTimer) clearTimeout(this.fadeTimer);
    if (this.reducedTimer) clearTimeout(this.reducedTimer);
    this.fadeTimer = null;
    this.reducedTimer = null;
  }
}
