import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import type { GalleryItem } from '../../../core/api/gallery.types';

@Component({
  selector: 'app-media-viewer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    popover: 'manual',
    '(keydown.escape)': 'close.emit()',
  },
  template: `
    <div class="scrim" (click)="close.emit()"></div>
    <div class="sheet" role="dialog" aria-modal="true" [attr.aria-label]="t('gallery.viewer.aria')">
      <span class="grabber" aria-hidden="true"></span>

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

      <footer class="actions">
        <button type="button" class="btn btn-secondary" (click)="close.emit()">{{ t('common.close') }}</button>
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

  private readonly overlayBoot = afterNextRender(() => {
    try {
      this.overlayHost.nativeElement.showPopover?.();
    } catch {
      return;
    }
  });

  readonly item = input.required<GalleryItem>();
  readonly url = input<string | null>(null);
  readonly resolving = input(false);
  readonly busy = input(false);
  readonly close = output<void>();
  readonly download = output<void>();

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
