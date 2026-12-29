import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterRenderEffect, computed, inject, input, signal, untracked } from '@angular/core';
import type { PublicLink } from '../../core/api/api.types';
import { brandLine, platformMeta } from '../../core/platforms/platforms';
import { GeminiFilter } from '../motion/gemini-filter';
import { PlatformIcon } from '../platform-icon/platform-icon';
import { TrailerPlayer } from '../trailer-player/trailer-player';

const FILTER_MIN_GAP_MS = 400;

@Component({
  selector: 'app-mini-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [GeminiFilter, PlatformIcon, TrailerPlayer],
  host: {
    '[class]': "'size-' + link().tileSize",
    '[style.--brand]': 'meta().color',
    '[style.--brand-line]': 'line()',
  },
  template: `
    <div class="body">
      @if (link().trailer; as trailer) {
        <app-trailer-player [script]="trailer" [platform]="link().platform" [playing]="playing()" [interactive]="interactive()" [filtering]="filtering()" />
      } @else {
        <div class="static" [style.background]="meta().gradient">
          @if (cover(); as media) {
            @if (coverIsVideo()) {
              <video class="cover" [src]="media" [muted]="link().coverMuted ?? true" loop playsinline preload="metadata" (error)="hideImage($event)"></video>
            } @else {
              <img class="cover" [src]="media" alt="" loading="lazy" referrerpolicy="no-referrer" (error)="hideImage($event)" />
            }
          }
          <div class="static-content">
            <app-platform-icon [platform]="link().platform" [size]="34" />
            <p class="static-title">{{ title() }}</p>
            @if (subtitle()) {
              <p class="static-sub">{{ subtitle() }}</p>
            }
          </div>
        </div>
        @if (filtering()) {
          @for (cycle of filterCycles(); track cycle) {
            <app-gemini-filter (done)="onFilterPassDone()" />
          }
        }
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      border-radius: 18px;
      overflow: hidden;
      background: #0b0b0d;
      box-shadow: var(--edge-soft);
      box-sizing: border-box;
      transition: box-shadow 0.35s var(--ease);
      container-type: inline-size;
    }
    :host(:hover) {
      box-shadow: 0 6px 18px -4px color-mix(in srgb, var(--brand-line, var(--brand)) 30%, transparent);
    }
    .body {
      flex: 1;
      min-height: 0;
      position: relative;
    }
    .body > app-gemini-filter {
      position: absolute;
      inset: 0;
      border-radius: inherit;
      pointer-events: none;
      z-index: 5;
    }
    .static {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: flex-end;
      padding: 10px;
    }
    video.cover {
      opacity: 1;
    }
    .cover {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      opacity: 0.9;
    }
    .static::after {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(180deg, rgba(0, 0, 0, 0) 30%, rgba(0, 0, 0, 0.72) 100%);
    }
    .static-content {
      position: relative;
      z-index: 1;
      display: flex;
      flex-direction: column;
      gap: 3px;
      color: #fff;
      min-width: 0;
      width: 100%;

      app-platform-icon {
        margin-bottom: 4px;
        --icon-size: clamp(22px, 24cqw, 40px) !important;
      }
    }
    .static-title {
      font-size: clamp(11px, 9cqw, 17px);
      font-weight: 700;
      letter-spacing: -0.02em;
      line-height: 1.1;
      overflow: hidden;
      text-overflow: ellipsis;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
    .static-sub {
      font-size: clamp(9px, 6cqw, 12px);
      opacity: 0.8;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    :host(.size-S) .static-sub {
      display: none;
    }
    @media (pointer: coarse) {
      :host(:hover) {
        box-shadow: none;
      }
    }
  `,
})
export class MiniScreen {
  readonly link = input.required<PublicLink>();
  readonly playing = input(true);
  readonly interactive = input(false);
  readonly filtering = input(false);

  private readonly filterCycle = signal(0);
  private filterPassAt = Number.NEGATIVE_INFINITY;
  private filterStalled = false;
  private destroyed = false;
  readonly filterCycles = computed(() => [this.filterCycle()]);

  readonly meta = computed(() => platformMeta(this.link().platform));
  readonly line = computed(() => brandLine(this.meta().color));
  readonly cover = computed(() => this.link().coverUrl || this.link().autoCoverUrl || this.link().preview?.image || null);
  readonly coverIsVideo = computed(() => {
    const link = this.link();
    if (link.coverUrl) return link.coverType === 'VIDEO' || /\.(mp4|webm|mov)(\?|#|$)/i.test(link.coverUrl);
    if (link.autoCoverUrl) return link.autoCoverType === 'VIDEO' || /\.(mp4|webm|mov)(\?|#|$)/i.test(link.autoCoverUrl);
    return false;
  });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
    });
    afterRenderEffect(() => {
      if (this.filtering()) return;
      untracked(() => {
        this.filterPassAt = Number.NEGATIVE_INFINITY;
        this.filterStalled = false;
      });
    });
    afterRenderEffect(() => {
      const playing = this.playing();
      const muted = this.link().coverMuted ?? true;
      untracked(() => {
        const video = this.host.nativeElement.querySelector<HTMLVideoElement>('video.cover');
        if (!video) return;
        video.muted = muted;
        if (playing) {
          void video.play().catch(() => {
            video.muted = true;
            void video.play().catch(() => undefined);
          });
        } else {
          video.pause();
        }
      });
    });
  }
  readonly title = computed(() => this.link().label?.trim() || this.link().preview?.title?.slice(0, 60) || this.meta().name);
  readonly subtitle = computed(() => {
    const preview = this.link().preview;
    if (this.link().label && preview?.title) return preview.title.slice(0, 70);
    return preview?.description?.slice(0, 80) ?? null;
  });

  onFilterPassDone(): void {
    if (this.destroyed || this.filterStalled || !this.filtering()) return;
    const now = performance.now();
    const gap = now - this.filterPassAt;
    this.filterPassAt = now;
    if (gap < FILTER_MIN_GAP_MS) {
      this.filterStalled = true;
      return;
    }
    queueMicrotask(() => {
      if (this.destroyed || this.filterStalled || !this.filtering()) return;
      this.filterCycle.update((n) => n + 1);
    });
  }

  hideImage(event: Event): void {
    (event.target as HTMLElement).style.display = 'none';
  }
}
