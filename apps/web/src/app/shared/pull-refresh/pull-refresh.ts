import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { pullDistance, pullProgress, pullsPage, scrollOffsets } from '../../core/motion/pull';
import { SCROLL_LOCK_CLASS } from '../../core/motion/scroll-lock';

const BLOCKED = 'app-layout-studio, [popover], [role="dialog"], [data-no-pull], input[type="range"], [role="slider"], canvas';
const ARM_PX = 10;
const RELOAD_DELAY_MS = 520;
const MARK_TOP = 2;
const MARK_HEIGHT = 24;

@Component({
  selector: 'app-pull-refresh',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.on]': 'distance() > 0 || refreshing()',
    '[class.dragging]': 'dragging()',
    '[class.ready]': 'progress() >= 1',
    '[class.refreshing]': 'refreshing()',
    '[style.--pull.px]': 'distance()',
    '[attr.aria-hidden]': 'refreshing() ? null : "true"',
  },
  template: `
    <div class="bubble" role="status" [attr.aria-label]="refreshing() ? t('common.loading') : null">
      <svg viewBox="0 0 30 28" fill="none" aria-hidden="true">
        <defs>
          <clipPath id="pull-refresh-fill">
            <rect x="0" [attr.y]="fillY()" width="30" [attr.height]="fillHeight()" />
          </clipPath>
        </defs>
        <g class="outline">
          <path d="M5.2 2h5.1L6.1 26H1z" />
          <path d="M14.1 10.4h5.1l-2.7 15.6h-5.1z" />
          <path d="M23 2h5.1L23.9 26h-5.1z" />
        </g>
        <g class="fill" clip-path="url(#pull-refresh-fill)">
          <path d="M5.2 2h5.1L6.1 26H1z" />
          <path d="M14.1 10.4h5.1l-2.7 15.6h-5.1z" />
          <path d="M23 2h5.1L23.9 26h-5.1z" />
        </g>
      </svg>
    </div>
  `,
  styleUrl: './pull-refresh.scss',
})
export class PullRefresh {
  private readonly document = inject(DOCUMENT);
  readonly t = inject(I18nService).t;

  private readonly pull = signal(0);
  readonly dragging = signal(false);
  readonly refreshing = signal(false);

  readonly distance = computed(() => (this.refreshing() ? pullDistance(Infinity) * 0.62 : pullDistance(this.pull())));
  readonly progress = computed(() => (this.refreshing() ? 1 : pullProgress(this.pull())));
  readonly fillHeight = computed(() => +(MARK_HEIGHT * this.progress()).toFixed(2));
  readonly fillY = computed(() => +(MARK_TOP + MARK_HEIGHT - this.fillHeight()).toFixed(2));

  private startX = 0;
  private startY = 0;
  private tracking = false;

  constructor() {
    const doc = this.document;
    const start = (event: TouchEvent): void => {
      this.tracking = false;
      if (this.refreshing() || event.touches.length !== 1) return;
      if (doc.body.classList.contains(SCROLL_LOCK_CLASS) || doc.querySelector('.cdk-drag-dragging')) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(BLOCKED)) return;
      if (!scrollOffsets(target, doc).every((top) => top <= 0)) return;
      const touch = event.touches[0];
      this.startX = touch.clientX;
      this.startY = touch.clientY;
      this.tracking = true;
    };
    const move = (event: TouchEvent): void => {
      if (!this.tracking) return;
      const touch = event.touches[0];
      if (!touch || event.touches.length > 1) return this.cancel();
      const dx = touch.clientX - this.startX;
      const dy = touch.clientY - this.startY;
      if (!this.dragging()) {
        if (Math.abs(dx) < ARM_PX && Math.abs(dy) < ARM_PX) return;
        if (!pullsPage(dx, dy, scrollOffsets(event.target, doc))) return this.cancel();
        this.dragging.set(true);
        this.startY = touch.clientY;
        return;
      }
      if (event.cancelable) event.preventDefault();
      this.pull.set(Math.max(0, touch.clientY - this.startY));
    };
    const end = (): void => {
      if (!this.tracking) return;
      const ready = this.dragging() && this.progress() >= 1;
      this.cancel();
      if (ready) this.refresh();
    };
    doc.addEventListener('touchstart', start, { passive: true });
    doc.addEventListener('touchmove', move, { passive: false });
    doc.addEventListener('touchend', end, { passive: true });
    doc.addEventListener('touchcancel', end, { passive: true });
    inject(DestroyRef).onDestroy(() => {
      doc.removeEventListener('touchstart', start);
      doc.removeEventListener('touchmove', move);
      doc.removeEventListener('touchend', end);
      doc.removeEventListener('touchcancel', end);
    });
  }

  private cancel(): void {
    this.tracking = false;
    this.dragging.set(false);
    this.pull.set(0);
  }

  private refresh(): void {
    this.refreshing.set(true);
    const view = this.document.defaultView;
    view?.setTimeout(() => view.location.reload(), RELOAD_DELAY_MS);
  }
}
