import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiErrorService } from '../../core/api/api-errors';
import { I18nService } from '../../core/i18n/i18n.service';
import { MAX_UPLOAD_BYTES, MAX_VIDEO_BYTES, MAX_VIDEO_SECONDS, UploadsService, type UploadKind } from '../../core/api/uploads.service';
import { ToastService } from '../toast/toast';
import { ImageCropper } from '../image-cropper/image-cropper';

export type MediaType = 'IMAGE' | 'VIDEO';

export interface MediaValue {
  url: string | null;
  type: MediaType;
}

export function isVideoUrl(url: string | null | undefined): boolean {
  return Boolean(url && /\.(mp4|webm|mov)(\?|#|$)/i.test(url));
}

@Component({
  selector: 'app-image-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, ImageCropper],
  host: {
    '[class.round]': "shape() === 'round'",
    '[class.dragging]': 'dragging()',
    '(dragover)': 'onDragOver($event)',
    '(dragleave)': 'dragging.set(false)',
    '(drop)': 'onDrop($event)',
  },
  template: `
    <div class="picker">
      <label class="drop" [class.has]="value()">
        @if (value(); as url) {
          @if (isVideo()) {
            <video [src]="url" [muted]="muted()" autoplay loop playsinline preload="metadata" (error)="broken.set(true)" [class.hidden]="broken()"></video>
            <span class="tag">{{ t('picker.videoTag') }}</span>
          } @else {
            <img [src]="url" alt="" referrerpolicy="no-referrer" (error)="broken.set(true)" [class.hidden]="broken()" />
          }
          @if (broken()) {
            <span class="broken">{{ t('picker.broken') }}</span>
          }
        } @else {
          <span class="icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M4 5a2 2 0 012-2h12a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V5zm2 0v10.6l3.3-3.3a1 1 0 011.4 0l2.3 2.3 4.3-4.3a1 1 0 011.4 0L20 11.6V5H6zm9.5 1.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3z" fill="currentColor"/></svg>
          </span>
          <span class="label">{{ placeholder() }}</span>
          <span class="sub">{{ allowVideo() ? t('picker.subVideo', { seconds: maxSeconds }) : t('picker.subImage') }}</span>
        }
        @if (busy()) {
          <span class="busy"><span class="spinner small"></span></span>
        }
        <input type="file" [accept]="accept()" [attr.capture]="capture() ? 'environment' : null" (change)="onFile($event)" [disabled]="busy()" />
      </label>
      @if (allowVideo() && isVideo()) {
        <button type="button" class="audio" [class.on]="!muted()" (click)="toggleMuted()" [attr.aria-pressed]="!muted()" [title]="t(muted() ? 'picker.audioOff' : 'picker.audioOn')">
          @if (muted()) {
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zm12.5 3l2.3-2.3-1.4-1.4L15 10.6l-2.4-2.3-1.4 1.4L13.6 12l-2.4 2.3 1.4 1.4 2.4-2.3 2.4 2.3 1.4-1.4L16.5 12z" fill="currentColor"/></svg>
          } @else {
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zm11 3a3 3 0 00-1.7-2.7v5.4A3 3 0 0015 12zm-1.7-7v2.1a5 5 0 010 9.8V19a7 7 0 000-14z" fill="currentColor"/></svg>
          }
          <span>{{ t(muted() ? 'picker.audioOff' : 'picker.audioOn') }}</span>
        </button>
      }
      <div class="controls">
        <button type="button" class="btn btn-secondary btn-sm url-toggle" [class.on]="urlMode()" (click)="urlMode.set(!urlMode())">{{ t(urlMode() ? 'picker.closeUrl' : 'picker.useUrl') }}</button>
        <ng-content />
        @if (value()) {
          <button type="button" class="btn btn-ghost btn-sm danger" (click)="clear()">{{ t('common.remove') }}</button>
        }
      </div>
      @if (urlMode()) {
        <input class="url" type="url" inputmode="url" autocapitalize="none" [ngModel]="value() ?? ''" (ngModelChange)="setUrl($event)" name="imageUrl" placeholder="https://..." />
      }
      @if (error(); as message) {
        <p class="error">{{ message }}</p>
      }
    </div>
    @if (pending(); as file) {
      <app-image-cropper
        [file]="file"
        [aspect]="cropAspect()"
        [round]="shape() === 'round'"
        [cutout]="cutout()"
        (confirm)="useCrop($event)"
        (cancel)="pending.set(null)"
      />
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .picker {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .drop {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      min-height: 120px;
      border-radius: var(--radius-m);
      box-shadow: var(--edge-soft);
      background: var(--surface-2);
      color: var(--text-2);
      cursor: pointer;
      overflow: hidden;
      transition: border-color 0.25s, background 0.25s;
      text-align: center;
      padding: 12px;

      &:hover,
      :host(.dragging) & {
        box-shadow: 0 0 0 1px var(--accent), var(--edge-soft);
        background: color-mix(in srgb, var(--accent) 10%, var(--surface-2));
      }

      &.has {
        border-style: solid;
        min-height: 150px;
        padding: 0;
      }

      img,
      video {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;

        &.hidden {
          display: none;
        }
      }

      .tag {
        position: absolute;
        top: 8px;
        left: 8px;
        padding: 2px 8px;
        border-radius: 999px;
        background: rgba(0, 0, 0, 0.55);
        color: #fff;
        font-size: 11px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.06em;
      }

      input {
        position: absolute;
        inset: 0;
        opacity: 0;
        cursor: pointer;
      }

      .icon svg {
        width: 30px;
        height: 30px;
      }

      .label {
        font-size: 14px;
        font-weight: 600;
        color: var(--text);
      }

      .sub {
        font-size: 12px;
        color: var(--text-2);
      }

      .broken {
        font-size: 12px;
      }

      .busy {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        background: rgba(0, 0, 0, 0.45);
      }
    }
    :host(.round) .drop {
      width: 128px;
      height: 128px;
      min-height: 0;
      border-radius: 50%;
      margin: 0 auto;

      .sub {
        display: none;
      }
      .label {
        font-size: 12px;
      }
    }
    .audio {
      align-self: center;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 28px;
      padding: 0 10px 0 6px;
      border-radius: 999px;
      background: var(--surface-2);
      color: var(--text-2);
      font-size: 11px;
      font-weight: 600;
      transition: background 0.2s, color 0.2s;

      svg {
        width: 16px;
        height: 16px;
      }

      &.on {
        background: color-mix(in srgb, var(--success) 18%, var(--surface-2));
        color: var(--success);
      }
    }
    .controls {
      display: flex;
      gap: 6px;
      justify-content: center;
      flex-wrap: wrap;

      .danger {
        color: var(--danger);
      }

      .url-toggle {
        color: var(--text);
        background: var(--surface-3);
        box-shadow: inset 0 0 0 1px var(--border-strong), var(--edge-soft);
        transition:
          color 0.3s var(--ease),
          background 0.3s var(--ease),
          box-shadow 0.3s var(--ease);
      }

      .url-toggle.on {
        color: var(--accent-contrast);
        background: var(--text);
        box-shadow: var(--edge-soft);
      }
    }
    .url {
      width: 100%;
      background: var(--surface-2);
      box-shadow: var(--edge-soft);
      border-radius: var(--radius-s);
      padding: 12px 14px;
      font-size: 16px;

      &:focus {
        outline: none;
        box-shadow: 0 0 0 1px var(--accent), var(--edge-soft);
      }
    }
    .error {
      font-size: 13px;
      color: var(--danger);
    }
    .spinner.small {
      width: 22px;
      height: 22px;
      border-width: 2px;
      border-color: rgba(255, 255, 255, 0.35);
      border-top-color: #fff;
    }
  `,
})
export class ImagePicker {
  readonly value = input<string | null>(null);
  readonly kind = input.required<UploadKind>();
  readonly placeholder = input('Enviar imagem');
  readonly shape = input<'round' | 'wide'>('wide');
  readonly aspect = input<number | null>(null);
  readonly capture = input(false);
  readonly allowVideo = input(false);
  readonly cutout = input(false);
  readonly muted = input(true);
  readonly valueChange = output<string | null>();
  readonly mediaChange = output<MediaValue>();
  readonly mutedChange = output<boolean>();

  private readonly uploads = inject(UploadsService);
  private readonly errors = inject(ApiErrorService);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;
  private readonly toast = inject(ToastService);

  readonly maxSeconds = MAX_VIDEO_SECONDS;
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly urlMode = signal(false);
  readonly dragging = signal(false);
  readonly broken = signal(false);
  readonly isVideo = computed(() => isVideoUrl(this.value()));
  readonly accept = computed(() => {
    const images = 'image/jpeg,image/png,image/webp,image/avif,image/tiff,image/gif,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.avif,.tif,.tiff,.gif,.heic,.heif';
    return this.allowVideo() ? `${images},video/mp4,video/webm,video/quicktime` : images;
  });
  readonly pending = signal<File | null>(null);
  readonly cropAspect = computed(() => this.aspect() ?? (this.shape() === 'round' ? 1 : 4 / 3));

  async useCrop(blob: Blob): Promise<void> {
    const source = this.pending();
    this.pending.set(null);
    if (!source) return;
    const name = source.name.replace(/\.[^.]+$/, '') + '.png';
    await this.upload(new File([blob], name, { type: 'image/png' }));
  }

  onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void this.send(file);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(true);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) void this.send(file);
  }

  setUrl(url: string): void {
    this.broken.set(false);
    this.error.set(null);
    this.emit(url.trim() || null);
  }

  clear(): void {
    this.broken.set(false);
    this.error.set(null);
    this.emit(null);
  }

  toggleMuted(): void {
    this.mutedChange.emit(!this.muted());
  }

  private emit(url: string | null): void {
    this.valueChange.emit(url);
    this.mediaChange.emit({ url, type: isVideoUrl(url) ? 'VIDEO' : 'IMAGE' });
  }

  private async send(file: File): Promise<void> {
    this.error.set(null);
    const isVideo = file.type.startsWith('video/');
    if (!isVideo && file.type.startsWith('image/') && !/^image\/(gif|svg\+xml)$/.test(file.type)) {
      this.pending.set(file);
      return;
    }
    if (!file.type.startsWith('image/') && !(isVideo && this.allowVideo())) {
      this.error.set(this.t(this.allowVideo() ? 'picker.error.type' : 'picker.error.typeImage'));
      return;
    }
    if (!isVideo && file.size > MAX_UPLOAD_BYTES) {
      this.error.set(this.t('picker.error.imageSize', { size: this.i18n.formatBytes(MAX_UPLOAD_BYTES) }));
      return;
    }
    if (isVideo) {
      if (file.size > MAX_VIDEO_BYTES) {
        this.error.set(this.t('picker.error.videoSize', { size: this.i18n.formatBytes(MAX_VIDEO_BYTES) }));
        return;
      }
      const seconds = await readVideoDuration(file);
      if (seconds !== null && seconds > MAX_VIDEO_SECONDS + 0.5) {
        this.error.set(this.t('picker.error.videoDuration', { max: MAX_VIDEO_SECONDS, seconds: Math.round(seconds) }));
        return;
      }
    }
    await this.upload(file);
  }

  private async upload(file: File): Promise<void> {
    this.busy.set(true);
    try {
      const result = await this.uploads.upload(this.kind(), file);
      this.broken.set(false);
      this.emit(result.url);
      this.toast.success(this.t(result.type === 'VIDEO' ? 'picker.uploaded.video' : 'picker.uploaded.image'));
    } catch (error) {
      this.error.set(this.errors.message(error, 'picker.error.upload'));
    } finally {
      this.busy.set(false);
    }
  }
}

function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    const done = (value: number | null) => {
      URL.revokeObjectURL(url);
      resolve(value);
    };
    video.onloadedmetadata = () => done(Number.isFinite(video.duration) ? video.duration : null);
    video.onerror = () => done(null);
    video.src = url;
  });
}
