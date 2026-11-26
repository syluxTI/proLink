import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, inject, input, untracked } from '@angular/core';
import type { PublicLink } from '../../core/api/api.types';
import { displayHandle, platformMeta } from '../../core/platforms/platforms';
import { PlatformIcon } from '../platform-icon/platform-icon';
import { TrailerPlayer } from '../trailer-player/trailer-player';

@Component({
  selector: 'app-mini-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PlatformIcon, TrailerPlayer],
  host: {
    '[class]': "'size-' + link().tileSize",
    '[style.--brand]': 'meta().color',
  },
  template: `
    <div class="bar">
      <app-platform-icon [platform]="link().platform" [size]="16" />
      <span class="bar-handle">{{ handle() }}</span>
      <span class="bar-dot" aria-hidden="true"></span>
    </div>
    <div class="body">
      @if (link().trailer; as trailer) {
        <app-trailer-player [script]="trailer" [platform]="link().platform" [playing]="playing()" />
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
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08), 0 10px 30px rgba(0, 0, 0, 0.25);
      container-type: inline-size;
    }
    .bar {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 9px;
      background: rgba(20, 20, 22, 0.9);
      color: #c7c7cc;
      font-size: 10px;
      font-weight: 600;
      letter-spacing: -0.005em;
      flex: 0 0 auto;
    }
    .bar-handle {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .bar-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #34c759;
      box-shadow: 0 0 8px #34c759;
    }
    .body {
      flex: 1;
      min-height: 0;
      position: relative;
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
  `,
})
export class MiniScreen {
  readonly link = input.required<PublicLink>();
  readonly playing = input(true);

  readonly meta = computed(() => platformMeta(this.link().platform));
  readonly cover = computed(() => this.link().coverUrl || this.link().preview?.image || null);
  readonly coverIsVideo = computed(() => this.link().coverType === 'VIDEO' || /\.(mp4|webm|mov)(\?|#|$)/i.test(this.link().coverUrl ?? ''));
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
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
  readonly handle = computed(() => displayHandle(this.link().platform, this.link().handle, this.link().url));
  readonly title = computed(() => this.link().label?.trim() || this.link().preview?.title?.slice(0, 60) || this.meta().name);
  readonly subtitle = computed(() => {
    const preview = this.link().preview;
    if (this.link().label && preview?.title) return preview.title.slice(0, 70);
    return preview?.description?.slice(0, 80) ?? null;
  });

  hideImage(event: Event): void {
    (event.target as HTMLElement).style.display = 'none';
  }
}
