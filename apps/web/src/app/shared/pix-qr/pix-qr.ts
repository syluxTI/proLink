import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import qrcode from 'qrcode-generator';

const QUIET = 2;
const FINDER = 7;

interface Shape {
  x: number;
  y: number;
  r: number;
}

@Component({
  selector: 'app-pix-qr',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg [attr.viewBox]="viewBox()" role="img" [attr.aria-label]="t('pixQr.aria')" preserveAspectRatio="xMidYMid meet">
      <rect class="ground" [attr.width]="size()" [attr.height]="size()" rx="2" />
      <g class="dots">
        @for (dot of dots(); track dot.x + ':' + dot.y) {
          <rect [attr.x]="dot.x + 0.05" [attr.y]="dot.y + 0.05" width="0.9" height="0.9" [attr.rx]="dot.r" />
        }
      </g>
      @for (eye of eyes(); track eye.x + ':' + eye.y) {
        <g class="eye">
          <rect class="ring" [attr.x]="eye.x + 0.35" [attr.y]="eye.y + 0.35" width="6.3" height="6.3" rx="2.1" />
          <rect class="pupil" [attr.x]="eye.x + 2.3" [attr.y]="eye.y + 2.3" width="2.4" height="2.4" rx="0.85" />
        </g>
      }
      <g class="mark" [attr.transform]="markTransform()">
        <rect x="-2.6" y="-2.6" width="5.2" height="5.2" rx="1.7" class="mark-bg" />
        <g transform="translate(-1.55, -1.3) scale(0.1033)">
          <path d="M5.2 2h5.1L6.1 26H1z" />
          <path d="M14.1 10.4h5.1l-2.7 15.6h-5.1z" />
          <path d="M23 2h5.1L23.9 26h-5.1z" />
        </g>
      </g>
    </svg>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
      line-height: 0;
    }
    svg {
      width: 100%;
      height: auto;
      display: block;
    }
    .ground {
      fill: var(--paper);
    }
    .dots rect,
    .eye .pupil {
      fill: var(--ink);
    }
    .eye .ring {
      fill: none;
      stroke: var(--ink);
      stroke-width: 0.9;
    }
    .mark-bg {
      fill: var(--paper);
    }
    .mark path {
      fill: var(--ink);
    }
  `,
})
export class PixQr {
  readonly t = inject(I18nService).t;
  readonly payload = input.required<string>();

  private readonly model = computed(() => {
    const qr = qrcode(0, 'H');
    qr.addData(this.payload());
    qr.make();
    return qr;
  });

  readonly count = computed(() => this.model().getModuleCount());
  readonly size = computed(() => this.count() + QUIET * 2);
  readonly viewBox = computed(() => `0 0 ${this.size()} ${this.size()}`);

  readonly eyes = computed(() => {
    const n = this.count();
    return [
      { x: QUIET, y: QUIET },
      { x: QUIET + n - FINDER, y: QUIET },
      { x: QUIET, y: QUIET + n - FINDER },
    ];
  });

  readonly dots = computed<Shape[]>(() => {
    const qr = this.model();
    const n = this.count();
    const center = n / 2;
    const hole = Math.max(3.2, n * 0.11);
    const out: Shape[] = [];
    for (let row = 0; row < n; row += 1) {
      for (let col = 0; col < n; col += 1) {
        if (!qr.isDark(row, col)) continue;
        if (this.inFinder(row, col, n)) continue;
        if (Math.abs(row + 0.5 - center) < hole && Math.abs(col + 0.5 - center) < hole) continue;
        out.push({ x: col + QUIET, y: row + QUIET, r: 0.26 });
      }
    }
    return out;
  });

  readonly markTransform = computed(() => {
    const mid = this.size() / 2;
    return `translate(${mid}, ${mid})`;
  });

  private inFinder(row: number, col: number, n: number): boolean {
    const near = (a: number, b: number) => a >= b && a < b + FINDER;
    return (
      (near(row, 0) && near(col, 0)) ||
      (near(row, 0) && near(col, n - FINDER)) ||
      (near(row, n - FINDER) && near(col, 0))
    );
  }
}
