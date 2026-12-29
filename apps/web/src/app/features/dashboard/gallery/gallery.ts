import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, output, signal } from '@angular/core';
import { ApiErrorService } from '../../../core/api/api-errors';
import { GalleryService } from '../../../core/api/gallery.service';
import {
  isActiveGeneration,
  type GalleryItem,
  type GalleryTab,
  type GalleryUsage,
  type GenerationRequest,
  type GenerationStatus,
  type GenerationUsage,
  type MediaKind,
  type MediaSource,
  type TrailerAsset,
} from '../../../core/api/gallery.types';
import { I18nService } from '../../../core/i18n/i18n.service';
import { PlatformTextService } from '../../../core/platforms/platform-text';
import { platformMeta } from '../../../core/platforms/platforms';
import { ToastService } from '../../../shared/toast/toast';
import { TrailerPlayer } from '../../../shared/trailer-player/trailer-player';
import { MediaViewer } from './media-viewer';

const POLL_MS = 8_000;

const RELEASE_DELAY_MS = 60_000;

const SKELETONS = [0, 1, 2, 3, 4, 5];

interface GalleryCard {
  key: string;
  item: GalleryItem | null;
  kind: MediaKind;
  source: MediaSource;
  status: GenerationStatus | null;
  createdAt: string;
}

function mergeItems(current: readonly GalleryItem[], fresh: readonly GalleryItem[]): GalleryItem[] {
  if (current.length === 0) return [...fresh];
  const byId = new Map(fresh.map((item) => [item.id, item]));
  const seen = new Set(current.map((item) => item.id));
  return [...fresh.filter((item) => !seen.has(item.id)), ...current.map((item) => byId.get(item.id) ?? item)];
}

@Component({
  selector: 'app-media-gallery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MediaViewer, TrailerPlayer],
  template: `
    <div class="head">
      <div class="head-text">
        <h2>{{ t('gallery.title') }}</h2>
        <p class="hint">{{ t('gallery.hint') }}</p>
      </div>

      <div class="segmented" role="radiogroup" [attr.aria-label]="t('gallery.kind.aria')">
        <button
          type="button"
          role="radio"
          [attr.aria-checked]="kind() === 'IMAGE'"
          [class.active]="kind() === 'IMAGE'"
          (click)="setKind('IMAGE')"
        >
          {{ t('gallery.kind.photos') }}
        </button>
        <button
          type="button"
          role="radio"
          [attr.aria-checked]="kind() === 'VIDEO'"
          [class.active]="kind() === 'VIDEO'"
          (click)="setKind('VIDEO')"
        >
          {{ t('gallery.kind.videos') }}
        </button>
        <button
          type="button"
          role="radio"
          [attr.aria-checked]="kind() === 'TRAILER'"
          [class.active]="kind() === 'TRAILER'"
          (click)="setKind('TRAILER')"
        >
          {{ t('gallery.kind.trailers') }}
        </button>
      </div>
    </div>

    @if (usage(); as quota) {
      <div class="usage">
        <div class="usage-text">
          <span class="label">{{ t('gallery.usage.title') }}</span>
          <strong>{{ usageLabel() }}</strong>
          <span class="micro soft">{{ remainingLabel() }}</span>
        </div>
        @if (quota.limit !== null && quota.limit > 0) {
          <div class="meter" role="img" [attr.aria-label]="usageLabel()">
            <span [style.inline-size.%]="usageRatio()"></span>
          </div>
        }
      </div>
    }

    @if (processingCount() > 0) {
      <p class="working" role="status">
        <span class="spinner" aria-hidden="true"></span>
        {{ t('gallery.processingHint', { count: processingCount() }) }}
      </p>
    }

    @if (loading()) {
      <ul class="grid" aria-busy="true" [attr.aria-label]="t('gallery.loading')">
        @for (slot of skeletons; track slot) {
          <li class="tile skeleton" aria-hidden="true"><span class="thumb"></span></li>
        }
      </ul>
    } @else if (error(); as message) {
      <div class="trouble" role="alert">
        <p>{{ message }}</p>
        <button type="button" class="btn btn-secondary btn-sm" (click)="reload()">{{ t('gallery.retry') }}</button>
      </div>
    } @else if (empty()) {
      <div class="empty">
        <span class="glyph" aria-hidden="true">
          @if (kind() === 'TRAILER') {
            <svg viewBox="0 0 24 24" fill="none"><path d="M4 6.5A2.5 2.5 0 016.5 4h11A2.5 2.5 0 0120 6.5v11a2.5 2.5 0 01-2.5 2.5h-11A2.5 2.5 0 014 17.5v-11z" stroke="currentColor" stroke-width="1.5" /><path d="M10.2 9.3l4.6 2.7-4.6 2.7V9.3z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" /></svg>
          } @else if (kind() === 'VIDEO') {
            <svg viewBox="0 0 24 24" fill="none"><path d="M4 7.5A2.5 2.5 0 016.5 5h7A2.5 2.5 0 0116 7.5v9A2.5 2.5 0 0113.5 19h-7A2.5 2.5 0 014 16.5v-9zm12 3.1l3.3-2.2a1 1 0 011.7.8v5.6a1 1 0 01-1.7.8L16 13.4v-2.8z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" /></svg>
          } @else {
            <svg viewBox="0 0 24 24" fill="none"><path d="M4 6.5A2.5 2.5 0 016.5 4h11A2.5 2.5 0 0120 6.5v11a2.5 2.5 0 01-2.5 2.5h-11A2.5 2.5 0 014 17.5v-11zm0 9.1l4.3-4a1.4 1.4 0 011.9 0l3.2 3 2-1.8a1.4 1.4 0 011.9 0L20 15.1" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" /><circle cx="9.2" cy="9.2" r="1.4" stroke="currentColor" stroke-width="1.5" /></svg>
          }
        </span>
        <strong>{{ t('gallery.empty.' + emptyKey() + '.title') }}</strong>
        <p>{{ t('gallery.empty.' + emptyKey() + '.text') }}</p>
      </div>
    } @else if (kind() === 'TRAILER') {
      <ul class="grid">
        @for (trailer of trailers(); track trailer.id) {
          <li class="tile trailer" [class.on]="trailer.attached">
            <button
              type="button"
              class="screen"
              [attr.aria-label]="t(playingId() === trailer.id ? 'gallery.trailer.pause' : 'gallery.trailer.play')"
              (click)="togglePlay(trailer.id)"
            >
              <app-trailer-player [script]="trailer.script" [platform]="trailer.platform" [playing]="playingId() === trailer.id" />
              @if (playingId() !== trailer.id) {
                <span class="play" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 7.2l8 4.8-8 4.8V7.2z" /></svg>
                </span>
              }
            </button>

            <div class="meta">
              <span class="tag ai">{{ trailerName(trailer) }}</span>
              <time class="micro soft" [attr.datetime]="trailer.createdAt">{{ i18n.formatDate(trailer.createdAt, 'short') }}</time>
            </div>

            <span class="state micro" [class.in-use]="trailer.attached">{{ trailerPlace(trailer) }}</span>

            <div class="row-actions">
              <button
                type="button"
                class="icon-btn"
                [disabled]="!trailer.linkExists || trailer.attached || busyId() !== null"
                [attr.aria-label]="t('gallery.trailer.apply')"
                [title]="t('gallery.trailer.apply')"
                (click)="applyTrailer(trailer)"
              >
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 20v-10m0 0l-3.6 3.6M12 10l3.6 3.6M5 5.5h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
              </button>
              <button
                type="button"
                class="icon-btn danger"
                [disabled]="busyId() !== null"
                [attr.aria-label]="t('gallery.trailer.delete')"
                [title]="t('gallery.trailer.delete')"
                (click)="removeTrailer(trailer)"
              >
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 7h14M9 7V4h6v3m-7 3v8m4-8v8M6 7l1 13h10l1-13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
              </button>
            </div>
          </li>
        }
      </ul>

      @if (cursor()) {
        <div class="more">
          <button type="button" class="btn btn-secondary btn-sm" [disabled]="loadingMore()" (click)="loadMore()">
            {{ loadingMore() ? t('common.loading') : t('gallery.loadMore') }}
          </button>
        </div>
      }
    } @else {
      <ul class="grid">
        @for (card of cards(); track card.key) {
          <li class="tile" [class.waiting]="card.item === null" [class.failed]="card.status === 'FAILED'">
            <button
              type="button"
              class="thumb"
              [disabled]="card.item === null"
              [attr.aria-label]="t('gallery.view')"
              (click)="open(card.item)"
            >
              @if (card.item?.thumbnailUrl; as src) {
                <img [src]="src" alt="" loading="lazy" decoding="async" />
              } @else {
                <span class="placeholder" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none"><path d="M5 5h14v14H5z" stroke="currentColor" stroke-width="1.4" /></svg>
                </span>
              }

              <span class="badge" aria-hidden="true">
                @if (card.kind === 'VIDEO') {
                  <svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 7.2l8 4.8-8 4.8V7.2z" /></svg>
                } @else {
                  <svg viewBox="0 0 24 24" fill="none"><circle cx="9" cy="9.5" r="1.6" stroke="currentColor" stroke-width="1.6" /><path d="M4.5 16.2l4-3.7 3 2.8 2-1.8 5.9 5.2" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" /></svg>
                }
              </span>

              @if (isWorking(card.status)) {
                <span class="veil">
                  <span class="spinner" aria-hidden="true"></span>
                  <span class="micro">{{ t('gallery.status.' + card.status) }}</span>
                </span>
              }
            </button>

            <div class="meta">
              <span class="tag" [class.ai]="card.source === 'AI'">{{ t(card.source === 'AI' ? 'gallery.source.ai' : 'gallery.source.upload') }}</span>
              <time class="micro soft" [attr.datetime]="card.createdAt">{{ i18n.formatDate(card.createdAt, 'short') }}</time>
            </div>

            @if ((card.item?.usedIn ?? []).length > 0) {
              <span class="state micro in-use" [title]="places(card.item)">{{ t('gallery.inUse') }}</span>
            }

            @if (card.status && card.status !== 'COMPLETED') {
              <span class="state micro" [class.bad]="card.status === 'FAILED' || card.status === 'CANCELED'">{{ t('gallery.status.' + card.status) }}</span>
            }

            <div class="row-actions">
              <button
                type="button"
                class="icon-btn"
                [disabled]="card.item === null"
                [attr.aria-label]="t('gallery.view')"
                [title]="t('gallery.view')"
                (click)="open(card.item)"
              >
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2.6 12S6 5.8 12 5.8 21.4 12 21.4 12 18 18.2 12 18.2 2.6 12 2.6 12z" stroke="currentColor" stroke-width="1.7" /><circle cx="12" cy="12" r="2.6" stroke="currentColor" stroke-width="1.7" /></svg>
              </button>
              <button
                type="button"
                class="icon-btn"
                [disabled]="card.item === null || busyId() === card.item?.id"
                [attr.aria-label]="t('gallery.download')"
                [title]="t('gallery.download')"
                (click)="startDownload(card.item)"
              >
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 4v10m0 0l-3.6-3.6M12 14l3.6-3.6M5 18.5h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
              </button>
              <button
                type="button"
                class="icon-btn danger"
                [disabled]="card.item === null || busyId() === card.item?.id"
                [attr.aria-label]="t('gallery.delete')"
                [title]="t('gallery.delete')"
                (click)="remove(card.item)"
              >
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 7h14M9 7V4h6v3m-7 3v8m4-8v8M6 7l1 13h10l1-13" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
              </button>
            </div>
          </li>
        }
      </ul>

      @if (cursor()) {
        <div class="more">
          <button type="button" class="btn btn-secondary btn-sm" [disabled]="loadingMore()" (click)="loadMore()">
            {{ loadingMore() ? t('common.loading') : t('gallery.loadMore') }}
          </button>
        </div>
      }
    }

    @if (viewing(); as media) {
      <app-media-viewer
        [item]="media"
        [url]="viewerUrl()"
        [resolving]="viewerLoading()"
        [busy]="busyId() === media.id"
        [usage]="places(media)"
        (close)="closeViewer()"
        (download)="startDownload(media)"
        (remove)="remove(media)"
      />
    }
  `,
  styleUrl: './gallery.scss',
})
export class MediaGallery {
  private readonly api = inject(GalleryService);
  private readonly errors = inject(ApiErrorService);
  private readonly toast = inject(ToastService);
  private readonly document = inject(DOCUMENT);

  readonly i18n = inject(I18nService);
  readonly platformText = inject(PlatformTextService);
  readonly t = this.i18n.t;
  readonly skeletons = SKELETONS;

  readonly unlinked = output<GalleryUsage[]>();
  readonly applied = output<void>();

  readonly kind = signal<GalleryTab>('IMAGE');
  readonly items = signal<GalleryItem[]>([]);
  readonly trailers = signal<TrailerAsset[]>([]);
  readonly playingId = signal<string | null>(null);
  readonly generations = signal<GenerationRequest[]>([]);
  readonly usage = signal<GenerationUsage | null>(null);
  readonly cursor = signal<string | null>(null);
  readonly loading = signal(true);
  readonly loadingMore = signal(false);
  readonly error = signal<string | null>(null);
  readonly busyId = signal<string | null>(null);
  readonly viewing = signal<GalleryItem | null>(null);
  readonly viewerUrl = signal<string | null>(null);
  readonly viewerLoading = signal(false);

  private timer: ReturnType<typeof setInterval> | null = null;

  private readonly placeholders = computed<GalleryCard[]>(() => {
    const wanted = this.kind();
    if (wanted === 'TRAILER') return [];
    const known = new Set<string>();
    for (const item of this.items()) {
      known.add(item.id);
      if (item.generationId) known.add(item.generationId);
    }
    return this.generations()
      .filter((request) => isActiveGeneration(request.status))
      .filter((request) => !known.has(request.id) && !(request.mediaId && known.has(request.mediaId)))
      .filter((request) => !request.kind || request.kind === wanted)
      .map((request) => ({
        key: `generation:${request.id}`,
        item: null,
        kind: wanted,
        source: 'AI' as MediaSource,
        status: request.status,
        createdAt: request.createdAt,
      }));
  });

  readonly cards = computed<GalleryCard[]>(() => [
    ...this.placeholders(),
    ...this.items().map((item) => ({
      key: item.id,
      item,
      kind: item.kind,
      source: item.source,
      status: item.status,
      createdAt: item.createdAt,
    })),
  ]);

  readonly processingCount = computed(
    () => this.placeholders().length + this.items().filter((item) => isActiveGeneration(item.status)).length,
  );

  readonly empty = computed(() => (this.kind() === 'TRAILER' ? this.trailers().length === 0 : this.cards().length === 0));

  readonly emptyKey = computed(() => {
    if (this.kind() === 'TRAILER') return 'trailers';
    return this.kind() === 'VIDEO' ? 'videos' : 'photos';
  });

  readonly working = computed(() => this.processingCount() > 0 || this.generations().some((request) => isActiveGeneration(request.status)));

  readonly usageLabel = computed(() => {
    const quota = this.usage();
    if (!quota) return '';
    if (quota.limit === null) return this.t('gallery.usage.usedOnly', { used: quota.used });
    return this.t('gallery.usage.used', { used: quota.used, total: quota.limit });
  });

  readonly remainingLabel = computed(() => {
    const quota = this.usage();
    if (!quota || quota.remaining === null) return '';
    if (quota.remaining <= 0) return this.t('gallery.usage.none');
    return this.t('gallery.usage.remaining', { count: quota.remaining });
  });

  readonly usageRatio = computed(() => {
    const quota = this.usage();
    if (!quota || quota.limit === null || quota.limit <= 0) return 0;
    return Math.min(100, Math.round((quota.used / quota.limit) * 100));
  });

  constructor() {
    void this.reload();
    effect(() => {
      if (this.working()) this.startPolling();
      else this.stopPolling();
    });
    inject(DestroyRef).onDestroy(() => {
      this.stopPolling();
      this.api.release(this.viewerUrl());
    });
  }

  places(item: GalleryItem | null): string {
    return (item?.usedIn ?? []).map((usage) => this.t('gallery.place.' + usage)).join(', ');
  }

  isWorking(status: GenerationStatus | null): boolean {
    return isActiveGeneration(status);
  }

  setKind(kind: GalleryTab): void {
    if (this.kind() === kind) return;
    this.kind.set(kind);
    this.viewing.set(null);
    this.playingId.set(null);
    void this.reload();
  }

  async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      if (this.kind() === 'TRAILER') {
        const page = await this.api.trailers();
        this.trailers.set(page.items);
        this.cursor.set(page.nextCursor);
      } else {
        const page = await this.api.list(this.mediaKind());
        this.items.set(page.items);
        this.cursor.set(page.nextCursor);
      }
    } catch (error) {
      if (this.kind() === 'TRAILER') this.trailers.set([]);
      else this.items.set([]);
      this.cursor.set(null);
      this.error.set(this.errors.message(error, 'gallery.error'));
    } finally {
      this.loading.set(false);
    }
    await this.refreshGenerations();
  }

  async loadMore(): Promise<void> {
    const cursor = this.cursor();
    if (!cursor || this.loadingMore()) return;
    this.loadingMore.set(true);
    try {
      if (this.kind() === 'TRAILER') {
        const page = await this.api.trailers(cursor);
        const seen = new Set(this.trailers().map((item) => item.id));
        this.trailers.update((list) => [...list, ...page.items.filter((item) => !seen.has(item.id))]);
        this.cursor.set(page.nextCursor);
      } else {
        const page = await this.api.list(this.mediaKind(), cursor);
        const seen = new Set(this.items().map((item) => item.id));
        this.items.update((list) => [...list, ...page.items.filter((item) => !seen.has(item.id))]);
        this.cursor.set(page.nextCursor);
      }
    } catch (error) {
      this.toast.error(this.errors.message(error, 'gallery.error'));
    } finally {
      this.loadingMore.set(false);
    }
  }

  trailerName(trailer: TrailerAsset): string {
    return trailer.label || trailer.handle || this.platformText.name(platformMeta(trailer.platform));
  }

  trailerPlace(trailer: TrailerAsset): string {
    if (trailer.attached) return this.t('gallery.trailer.onLink');
    if (!trailer.linkExists) return this.t('gallery.trailer.orphan');
    return this.t('gallery.trailer.saved');
  }

  togglePlay(id: string): void {
    this.playingId.update((current) => (current === id ? null : id));
  }

  async applyTrailer(trailer: TrailerAsset): Promise<void> {
    if (this.busyId() !== null || trailer.attached || !trailer.linkExists) return;
    this.busyId.set(trailer.id);
    try {
      await this.api.applyTrailer(trailer.id);
      this.trailers.update((list) =>
        list.map((item) => ({ ...item, attached: item.id === trailer.id ? true : item.linkId === trailer.linkId ? false : item.attached })),
      );
      this.toast.success(this.t('gallery.trailer.applied'));
      this.applied.emit();
    } catch (error) {
      this.toast.error(this.errors.message(error, 'gallery.trailer.applyError'));
    } finally {
      this.busyId.set(null);
    }
  }

  async removeTrailer(trailer: TrailerAsset): Promise<void> {
    if (this.busyId() !== null) return;
    const view = this.document.defaultView;
    if (!view?.confirm(this.t('gallery.trailer.confirmDelete'))) return;
    this.busyId.set(trailer.id);
    try {
      await this.api.removeTrailer(trailer.id);
      if (this.playingId() === trailer.id) this.playingId.set(null);
      this.trailers.update((list) => list.filter((item) => item.id !== trailer.id));
      this.toast.show(this.t('gallery.trailer.deleted'));
    } catch (error) {
      this.toast.error(this.errors.message(error, 'gallery.deleteError'));
    } finally {
      this.busyId.set(null);
    }
  }

  private mediaKind(): MediaKind {
    return this.kind() === 'VIDEO' ? 'VIDEO' : 'IMAGE';
  }

  open(item: GalleryItem | null): void {
    if (!item || isActiveGeneration(item.status)) return;
    const previous = this.viewerUrl();
    this.viewing.set(item);
    this.viewerUrl.set(item.url ?? null);
    this.api.release(previous);
    void this.resolveViewerUrl(item);
  }

  closeViewer(): void {
    const previous = this.viewerUrl();
    this.viewing.set(null);
    this.viewerUrl.set(null);
    this.viewerLoading.set(false);
    this.api.release(previous);
  }

  private async resolveViewerUrl(item: GalleryItem): Promise<void> {
    if (item.url) return;
    this.viewerLoading.set(true);
    try {
      const url = await this.api.download(item.id);
      if (this.viewing()?.id === item.id) this.viewerUrl.set(url);
    } catch {
      return;
    } finally {
      this.viewerLoading.set(false);
    }
  }

  async remove(item: GalleryItem | null): Promise<void> {
    if (!item || this.busyId() !== null) return;
    const view = this.document.defaultView;
    const question =
      item.usedIn.length > 0
        ? this.t('gallery.confirmDeleteInUse', { places: this.places(item) })
        : this.t('gallery.confirmDelete');
    if (!view?.confirm(question)) return;
    this.busyId.set(item.id);
    try {
      const unlinked = await this.api.remove(item.id);
      if (this.viewing()?.id === item.id) this.closeViewer();
      this.items.update((list) => list.filter((media) => media.id !== item.id));
      this.toast.show(this.t(unlinked.length > 0 ? 'gallery.deletedUnlinked' : 'gallery.deleted'));
      if (unlinked.length > 0) this.unlinked.emit(unlinked);
    } catch (error) {
      this.toast.error(this.errors.message(error, 'gallery.deleteError'));
    } finally {
      this.busyId.set(null);
    }
  }

  async startDownload(item: GalleryItem | null): Promise<void> {
    if (!item || this.busyId() !== null) return;
    this.busyId.set(item.id);
    try {
      const url = await this.api.download(item.id);
      const anchor = this.document.createElement('a');
      anchor.href = url;
      anchor.rel = 'noopener';
      anchor.target = '_blank';
      anchor.download = item.originalName ?? '';
      this.document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      if (url !== this.viewerUrl()) setTimeout(() => this.api.release(url), RELEASE_DELAY_MS);
    } catch (error) {
      this.toast.error(this.errors.message(error, 'gallery.downloadError'));
    } finally {
      this.busyId.set(null);
    }
  }

  private async refreshGenerations(): Promise<void> {
    try {
      const feed = await this.api.generations();
      this.generations.set(feed.items);
      if (feed.usage) this.usage.set(feed.usage);
    } catch {
      return;
    }
  }

  private async poll(): Promise<void> {
    if (this.kind() === 'TRAILER') {
      await this.refreshGenerations();
      return;
    }
    try {
      const [page, feed] = await Promise.all([this.api.list(this.mediaKind()), this.api.generations()]);
      const empty = this.items().length === 0;
      this.items.update((list) => mergeItems(list, page.items));
      if (empty) this.cursor.set(page.nextCursor);
      this.generations.set(feed.items);
      if (feed.usage) this.usage.set(feed.usage);
    } catch {
      return;
    }
  }

  private startPolling(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.poll(), POLL_MS);
  }

  private stopPolling(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }
}
