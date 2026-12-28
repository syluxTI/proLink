import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { MotionService } from '../../../core/motion/motion';
import { ScrollLockService } from '../../../core/motion/scroll-lock';
import { closeSheet, openSheet } from '../../../shared/motion/sheet-anim';
import { SheetDrag } from '../../../shared/motion/sheet-drag';
import type { GalleryItem } from '../../../core/api/gallery.types';

const VIEWER_SHEET_MS = 280;

@Component({
  selector: 'app-media-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    popover: 'manual',
    '(keydown.escape)': 'dismiss()',
  },
  template: `
    <div class="scrim" (click)="dismiss()"></div>
    <div class="sheet" role="dialog" aria-modal="true" [attr.aria-label]="t('gallery.viewer.aria')">
      <header
        class="handle"
        (pointerdown)="drag.down($event)"
        (pointermove)="drag.move($event)"
        (pointerup)="drag.up($event)"
        (pointercancel)="drag.up($event)"
      >
        <span class="grabber" aria-hidden="true"></span>
      </header>

      <div class="frame" [class.video]="item().kind === 'VIDEO'">
        @if (mediaUrl(); as src) {
          @if (item().kind === 'VIDEO') {
            <video [src]="src" [poster]="item().thumbnailUrl ?? ''" controls playsinline preload="metadata"></video>
          } @else {
            <img [src]="src" [alt]="t('gallery.viewer.aria')" decoding="async" />
          }
        } @else if (resolving()) {
          <span class="spinner" aria-hidden="true"></span>
        } @else {
          <p class="blank">{{ t('gallery.unavailable') }}</p>
        }
      </div>

      <div class="facts">
        <span class="tag">{{ t(item().source === 'AI' ? 'gallery.source.ai' : 'gallery.source.upload') }}</span>
        <span class="micro soft">{{ i18n.formatDateTime(item().createdAt) }}</span>
        @if (dimensions(); as size) {
          <span class="micro soft">{{ size }}</span>
        }
        @if (duration(); as seconds) {
          <span class="micro soft">{{ seconds }}</span>
        }
        @if (item().bytes > 0) {
          <span class="micro soft">{{ i18n.formatBytes(item().bytes) }}</span>
        }
      </div>

      @if (usage()) {
        <p class="in-use" role="note">{{ t('gallery.viewer.inUse', { places: usage() }) }}</p>
      }

      <footer class="actions">
        <button type="button" class="btn btn-secondary" (click)="dismiss()">{{ t('common.close') }}</button>
        <button type="button" class="btn btn-danger" [disabled]="busy()" (click)="remove.emit()">
          {{ t('gallery.delete') }}
        </button>
        <button type="button" class="btn btn-primary" [disabled]="busy()" (click)="download.emit()">
          {{ busy() ? t('common.loading') : t('gallery.download') }}
        </button>
      </footer>
    </div>
  `,
  styleUrl: './media-viewer.scss',
})
export class MediaViewer {
  private readonly overlayHost = inject<ElementRef<HTMLElement & { showPopover?: () => void }>>(ElementRef);

  private readonly motion = inject(MotionService);
  private readonly scrollLock = inject(ScrollLockService);
  private closing = false;

  constructor() {
    this.scrollLock.lock();
    inject(DestroyRef).onDestroy(() => this.scrollLock.unlock());
  }

  readonly drag = new SheetDrag({
    sheet: () => this.sheet,
    scrim: () => this.scrim,
    close: () => this.dismiss(),
    reducedMotion: () => this.motion.reducedMotion(),
    duration: VIEWER_SHEET_MS,
  });

  private readonly overlayBoot = afterNextRender(() => {
    try {
      this.overlayHost.nativeElement.showPopover?.();
    } catch {
      /* popover indisponível: o visualizador segue como overlay fixo */
    }
    const { scrim, sheet } = this;
    if (this.motion.reducedMotion()) {
      if (scrim) scrim.style.opacity = '1';
      if (sheet) sheet.style.transform = 'translateY(0)';
      return;
    }
    openSheet(scrim, sheet, VIEWER_SHEET_MS);
  });

  private get scrim(): HTMLElement | null {
    return this.overlayHost.nativeElement.querySelector('.scrim');
  }

  private get sheet(): HTMLElement | null {
    return this.overlayHost.nativeElement.querySelector('.sheet');
  }

  dismiss(): void {
    if (this.closing) return;
    this.closing = true;
    const { scrim, sheet } = this;
    const done = (): void => this.close.emit();
    if (this.motion.reducedMotion() || !sheet) {
      done();
      return;
    }
    closeSheet(scrim, sheet, done, VIEWER_SHEET_MS);
  }

  readonly item = input.required<GalleryItem>();
  readonly url = input<string | null>(null);
  readonly resolving = input(false);
  readonly busy = input(false);
  readonly usage = input('');
  readonly close = output<void>();
  readonly download = output<void>();
  readonly remove = output<void>();

  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly mediaUrl = computed(() => this.url()?.trim() || this.item().url?.trim() || this.item().thumbnailUrl?.trim() || null);

  readonly dimensions = computed(() => {
    const { width, height } = this.item();
    if (!width || !height) return null;
    return this.t('gallery.meta.dimensions', { width, height });
  });

  readonly duration = computed(() => {
    const ms = this.item().durationMs;
    if (!ms || ms <= 0) return null;
    return this.i18n.formatSeconds(Math.round(ms / 100) / 10);
  });
}
