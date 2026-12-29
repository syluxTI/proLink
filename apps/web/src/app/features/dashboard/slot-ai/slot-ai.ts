import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, input, output, signal } from '@angular/core';
import type { Platform, PublicLink } from '../../../core/api/api.types';
import { ApiErrorService } from '../../../core/api/api-errors';
import { GalleryService } from '../../../core/api/gallery.service';
import type { GenerationUsage } from '../../../core/api/gallery.types';
import { LinksService } from '../../../core/api/links.service';
import type { TrailerScript } from '../../../core/api/trailer.types';
import { I18nService } from '../../../core/i18n/i18n.service';
import { MAX_TRAILER_KEYWORDS, TRAILER_STYLE_KEYWORDS, keywordBriefing } from '../../../core/trailer/trailer-keywords';
import { KeywordPills } from '../../../shared/keyword-pills/keyword-pills';
import { GeminiFilter } from '../../../shared/motion/gemini-filter';
import { ToastService } from '../../../shared/toast/toast';
import { TrailerPlayer } from '../../../shared/trailer-player/trailer-player';
import { TvReveal } from '../../../shared/tv-reveal/tv-reveal';

@Component({
  selector: 'app-slot-ai',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [GeminiFilter, KeywordPills, TrailerPlayer, TvReveal],
  template: `
    <div class="slot-ai">
      <div class="cta-row">
        @if (showRemove()) {
          <button
            type="button"
            class="btn btn-sm remove-bubble liquid-glass"
            [disabled]="busy()"
            (click)="remove()"
          >
            {{ t('layout.slots.removeTrailer') }}
          </button>
        }
        <button
          type="button"
          class="btn btn-glass btn-sm ai-cta"
          [class.is-busy]="busy()"
          [disabled]="!verified() || busy()"
          (click)="generate()"
        >
          @if (busy()) {
            <span class="load-ring" aria-hidden="true"></span>
            <span class="load-text">{{ t('layout.slots.generating') }}</span>
            <span class="load-dots" aria-hidden="true"><i></i><i></i><i></i></span>
          } @else {
            ✦ {{ hasTrailer() ? t('layout.slots.regenerate') : t('layout.slots.generate') }}
          }
        </button>
      </div>

      @if (!verified()) {
        <span class="note soft">{{ t('layout.slots.needHandle') }}</span>
      } @else {
        <div class="keywords">
          <p class="label">{{ t('layout.slots.keywords') }}</p>
          <app-keyword-pills
            [options]="keywordOptions"
            [selected]="keywords()"
            [max]="maxKeywords"
            [disabled]="busy()"
            (selectedChange)="keywords.set($event)"
          />
          <span class="note soft">{{ t('layout.slots.keywordsHint', { count: maxKeywords }) }}</span>
        </div>
      }

      <app-tv-reveal [open]="stageOpen()" ratio="4 / 5" [attr.aria-label]="t('layout.slots.trailerAria')">
        @if (script(); as film) {
          <app-trailer-player [script]="film" [platform]="platform()" [playing]="true" [filtering]="busy()" />
        } @else if (busy()) {
          @for (cycle of filterCycles(); track cycle) {
            <app-gemini-filter (done)="onFilterDone()" />
          }
        }
      </app-tv-reveal>

      @if (stageOpen() && quotaText(); as text) {
        <p class="quota">{{ text }}</p>
      }
    </div>
  `,
  styleUrl: './slot-ai.scss',
})
export class SlotAi {
  readonly platform = input.required<Platform>();
  readonly handle = input('');
  readonly url = input<string | null>(null);
  readonly verified = input(false);
  readonly link = input<PublicLink | null>(null);
  readonly changed = output<void>();

  private readonly linksApi = inject(LinksService);
  private readonly gallery = inject(GalleryService);
  private readonly errors = inject(ApiErrorService);
  private readonly toast = inject(ToastService);
  readonly t = inject(I18nService).t;

  readonly keywordOptions = TRAILER_STYLE_KEYWORDS;
  readonly maxKeywords = MAX_TRAILER_KEYWORDS;
  readonly keywords = signal<string[]>([]);
  readonly busy = signal(false);
  readonly quota = signal<GenerationUsage | null>(null);

  private readonly fresh = signal<TrailerScript | null>(null);
  private readonly ownId = signal<string | null>(null);
  private readonly dropped = signal(false);
  private readonly cycle = signal(0);

  readonly filterCycles = computed(() => [this.cycle()]);
  readonly script = computed(() => (this.dropped() ? null : (this.fresh() ?? this.link()?.trailer ?? null)));
  readonly hasTrailer = computed(() => this.script() !== null);
  readonly showRemove = computed(() => this.hasTrailer() && !this.busy());
  readonly stageOpen = computed(() => this.busy() || this.hasTrailer());

  readonly quotaText = computed(() => {
    const quota = this.quota();
    if (!quota || quota.remaining === null) return '';
    if (quota.remaining <= 0) return this.t('layout.slots.remainingNone');
    return this.t('layout.slots.remaining', { count: quota.remaining });
  });

  constructor() {
    afterNextRender(() => {
      if (this.hasTrailer()) void this.loadQuota();
    });
  }

  onFilterDone(): void {
    if (this.busy()) this.cycle.update((value) => value + 1);
  }

  async generate(): Promise<void> {
    if (!this.verified() || this.busy()) return;
    this.busy.set(true);
    this.dropped.set(false);
    try {
      const id = await this.linkId();
      const updated = await this.linksApi.generateTrailer(id, keywordBriefing(this.keywords()) || undefined, 'hype');
      this.fresh.set(updated.trailer?.script ?? null);
      this.changed.emit();
      void this.loadQuota();
    } catch (error) {
      this.toast.error(this.errors.message(error, 'dashboard.trailer.error'));
    } finally {
      this.busy.set(false);
    }
  }

  async remove(): Promise<void> {
    const id = this.link()?.id ?? this.ownId();
    if (!id || this.busy()) return;
    this.busy.set(true);
    try {
      await this.linksApi.removeTrailer(id);
      this.fresh.set(null);
      this.dropped.set(true);
      this.toast.success(this.t('dashboard.trailer.removed'));
      this.changed.emit();
    } catch (error) {
      this.toast.error(this.errors.message(error));
    } finally {
      this.busy.set(false);
    }
  }

  private async linkId(): Promise<string> {
    const current = this.link()?.id ?? this.ownId();
    if (current) return current;
    const text = this.handle().trim();
    const created = await this.linksApi.create({
      platform: this.platform(),
      ...(text ? { handle: text } : {}),
      ...(this.url() ? { url: this.url() as string } : {}),
    });
    this.ownId.set(created.id);
    return created.id;
  }

  private async loadQuota(): Promise<void> {
    try {
      this.quota.set(await this.gallery.generationUsage());
    } catch {
      return;
    }
  }
}
