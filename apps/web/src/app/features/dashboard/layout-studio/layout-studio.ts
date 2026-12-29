import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Platform, PublicLink, Theme } from '../../../core/api/api.types';
import { LINK_CHECK_DELAY_MS, LinksService, linkCheckState, type LinkCheckState } from '../../../core/api/links.service';
import type { PageBackground } from '../../../core/api/trailer.types';
import { I18nService } from '../../../core/i18n/i18n.service';
import { pullsPage, scrollOffsets } from '../../../core/motion/pull';
import {
  SLOT_SOURCES,
  type MediaSlot,
  type PageLayout,
} from '../../../core/layout/page-layout';
import { PAGE_PRESETS } from '../../../core/layout/page-presets';
import { TITLE_PRESETS } from '../../../core/layout/title-presets';
import { handlePrefix, inputFromLink, linkFromInput, wantsHandle } from '../../../core/platforms/handle-url';
import { PLATFORM_LIST, isVerifiable, platformMeta } from '../../../core/platforms/platforms';
import { BrandTitle } from '../../../shared/brand-title/brand-title';
import { ImagePicker } from '../../../shared/image-picker/image-picker';
import { LiquidRange } from '../../../shared/liquid-range/liquid-range';
import { PlatformIcon } from '../../../shared/platform-icon/platform-icon';
import { PremiumGate } from '../../../shared/premium-gate/premium-gate';
import { SlotAi } from '../slot-ai/slot-ai';

export { pullsPage };

export type StudioSection = 'all' | 'page' | 'media' | 'hero' | 'title' | 'slots';

export type SlotCheck = LinkCheckState;

@Component({
  selector: 'app-layout-studio',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, BrandTitle, ImagePicker, LiquidRange, PlatformIcon, PremiumGate, SlotAi],
  template: `
    <section class="studio">
      <app-premium-gate capability="VISUAL_EDITING">
        <div class="panel liquid-glass">
          @if (grouped()) {
            <header class="panel-head">
              <p class="label">{{ t('layout.panel.title') }}</p>
              @if (activeLabel(); as name) {
                <span class="active-model">{{ name }}</span>
              }
            </header>
          }

          @if (showHero()) {
          <section class="block">
            <header class="block-head">
              <p class="label">{{ t('layout.hero.title') }}</p>
              <span class="note soft">{{ t('layout.hero.hint') }}</span>
            </header>
            <app-image-picker
              kind="background"
              [cutout]="true"
              [placeholder]="t('layout.hero.upload')"
              [value]="layout().hero.imageUrl"
              (valueChange)="patchHero({ imageUrl: $event })"
            />
            @if (layout().hero.imageUrl; as hero) {
              <div class="hero-preview">
                <span
                  class="hero-frame"
                  [style.--hero-scale]="layout().hero.scale"
                  [style.--hero-x.%]="layout().hero.offsetX"
                  [style.--hero-y.%]="layout().hero.offsetY"
                  [style.--hero-shadow]="layout().hero.shadow"
                >
                  <img [src]="hero" alt="" referrerpolicy="no-referrer" />
                  <span class="hero-floor" aria-hidden="true"></span>
                </span>
                <span class="note soft">{{ t('layout.hero.preview') }}</span>
              </div>

              <div class="sliders">
                <label class="range">
                  <span class="range-head">
                    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="M4 10V4h6M20 14v6h-6M4 4l6.5 6.5M20 20l-6.5-6.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                    {{ t('layout.hero.scale', { value: percent(layout().hero.scale) }) }}
                  </span>
                  <app-liquid-range glyph="none" [min]="0.6" [max]="1.8" [step]="0.02" [value]="layout().hero.scale" [ariaLabel]="t('layout.hero.scaleAria')" (valueChange)="patchHero({ scale: $event })" />
                </label>
                <label class="range">
                  <span class="range-head">
                    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="M3 12h18M6.5 8.5L3 12l3.5 3.5M17.5 8.5L21 12l-3.5 3.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                    {{ t('layout.hero.offsetX', { value: layout().hero.offsetX }) }}
                  </span>
                  <app-liquid-range glyph="none" [min]="-50" [max]="50" [step]="1" [value]="layout().hero.offsetX" [ariaLabel]="t('layout.hero.offsetXAria')" (valueChange)="patchHero({ offsetX: $event })" />
                </label>
                <label class="range">
                  <span class="range-head">
                    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path d="M12 3v18M8.5 6.5L12 3l3.5 3.5M8.5 17.5L12 21l3.5-3.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                    {{ t('layout.hero.offsetY', { value: layout().hero.offsetY }) }}
                  </span>
                  <app-liquid-range glyph="none" [min]="-50" [max]="50" [step]="1" [value]="layout().hero.offsetY" [ariaLabel]="t('layout.hero.offsetYAria')" (valueChange)="patchHero({ offsetY: $event })" />
                </label>
                <label class="range">
                  <span class="range-head">
                    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <ellipse cx="12" cy="18.4" rx="7.2" ry="2.4" fill="currentColor" fill-opacity="0.35" />
                      <circle cx="12" cy="10" r="5.4" stroke="currentColor" stroke-width="1.8" />
                    </svg>
                    {{ t('layout.hero.shadow', { value: percent(layout().hero.shadow) }) }}
                  </span>
                  <app-liquid-range glyph="none" [min]="0" [max]="1" [step]="0.05" [value]="layout().hero.shadow" [ariaLabel]="t('layout.hero.shadowAria')" (valueChange)="patchHero({ shadow: $event })" />
                </label>
              </div>
            }
          </section>
          }

          @if (showTitle()) {
          <section class="block">
            <header class="block-head">
              <p class="label">{{ t('layout.title.title') }}</p>
              <span class="note soft">{{ t('layout.title.hint') }}</span>
            </header>
            <div class="field">
              <label for="layout-brand">{{ t('layout.title.field') }}</label>
              <input
                id="layout-brand"
                type="text"
                maxlength="40"
                autocomplete="organization"
                [placeholder]="t('layout.title.placeholder')"
                [ngModel]="layout().title.text"
                (ngModelChange)="patchTitle({ text: $event })"
              />
            </div>
            <div class="duo-colors title-colors">
              <label class="color-chip">
                <span class="dot" [style.background]="layout().title.color"></span>
                <span>{{ t('layout.title.color') }}</span>
                <input type="color" [value]="layout().title.color" (input)="patchTitle({ color: upper($any($event.target).value) })" />
              </label>
              <label class="color-chip">
                <span class="dot" [style.background]="layout().title.accent"></span>
                <span>{{ t('layout.title.accent') }}</span>
                <input type="color" [value]="layout().title.accent" (input)="patchTitle({ accent: upper($any($event.target).value) })" />
              </label>
            </div>
            <div class="title-grid" role="radiogroup" [attr.aria-label]="t('layout.title.presets')">
              @for (preset of titlePresets; track preset.id) {
                <button
                  type="button"
                  role="radio"
                  class="title-option"
                  [class.on]="layout().title.preset === preset.id"
                  [attr.aria-checked]="layout().title.preset === preset.id"
                  [title]="preset.label"
                  (click)="patchTitle({ preset: preset.id })"
                >
                  <app-brand-title [text]="titleSample()" [presetId]="preset.id" [color]="layout().title.color" [accent]="layout().title.accent" [base]="15" />
                  <span class="title-name">{{ preset.label }}</span>
                </button>
              }
            </div>
          </section>
          }

          @if (showSlots()) {
          <section class="block">
            <header class="block-head">
              <p class="label">{{ t('layout.slots.title') }}</p>
              <span class="note soft">{{ t('layout.slots.hint') }}</span>
            </header>
            <div class="slot-list">
              @for (slot of layout().slots; track slot.id) {
                <div class="slot-card">
                    <div class="slot-body">
                      <p class="label">{{ t('layout.slots.source') }}</p>
                      <div class="chips" role="radiogroup" [attr.aria-label]="t('layout.slots.source')">
                        @for (source of sources; track source) {
                          <button
                            type="button"
                            role="radio"
                            class="chip"
                            [class.on]="slot.source === source"
                            [attr.aria-checked]="slot.source === source"
                            (click)="patchSlot(slot.id, { source })"
                          >
                            {{ t('layout.source.' + source) }}
                          </button>
                        }
                      </div>

                      <p class="label">{{ t('layout.slots.network') }}</p>
                      @if (slot.platform; as chosen) {
                        <div class="net-chosen">
                          <app-platform-icon [platform]="chosen" [size]="34" />
                          <strong>{{ platformName(chosen) }}</strong>
                          <button type="button" class="chip" (click)="clearNetwork(slot.id)">{{ t('layout.slots.changeNetwork') }}</button>
                        </div>
                        <div class="field">
                          <label [attr.for]="'slot-link-' + slot.id">{{ t(linkLabel(chosen)) }}</label>
                          <div class="prefixed" [class.checked]="checkOf(slot) === 'ok'" [class.missing]="checkOf(slot) === 'bad'" [class.suspect]="checkOf(slot) === 'suspicious'">
                            @if (prefixFor(chosen); as prefix) {
                              <span class="prefix">{{ prefix }}</span>
                            }
                            <input
                              [id]="'slot-link-' + slot.id"
                              [type]="chosen === 'EMAIL' ? 'email' : usesHandle(chosen) ? 'text' : 'url'"
                              [attr.inputmode]="chosen === 'EMAIL' ? 'email' : usesHandle(chosen) ? 'text' : 'url'"
                              autocomplete="off"
                              autocapitalize="none"
                              spellcheck="false"
                              [attr.aria-invalid]="checkOf(slot) === 'bad' ? 'true' : null"
                              [placeholder]="linkPlaceholder(chosen)"
                              [ngModel]="linkText(slot)"
                              (ngModelChange)="setLink(slot, $event)"
                            />
                            @if (checkOf(slot) === 'ok') {
                              <span class="seal" role="img" [attr.aria-label]="t('layout.slots.checkOk')">✅</span>
                            }
                          </div>
                          @switch (checkOf(slot)) {
                            @case ('checking') {
                              <span class="note soft" aria-live="polite">{{ t('layout.slots.checking') }}</span>
                            }
                            @case ('bad') {
                              <span class="note missing-note" role="alert">{{ t('layout.slots.checkMissing') }}</span>
                            }
                            @case ('blocked') {
                              <span class="note missing-note">{{ t('linkEditor.checkBlocked') }}</span>
                            }
                            @case ('suspicious') {
                              <span class="note suspect-note" role="alert">{{ t('linkEditor.checkSuspect') }}</span>
                            }
                            @default {
                              <span class="note soft">{{ t('layout.slots.linkHint') }}</span>
                            }
                          }
                        </div>
                      } @else {
                        <div class="net-grid">
                          @for (platform of freePlatforms(); track platform.key) {
                            <button
                              type="button"
                              class="net"
                              [title]="platform.name"
                              [attr.aria-label]="platform.name"
                              (click)="pickNetwork(slot.id, platform.key)"
                            >
                              <app-platform-icon [platform]="platform.key" [size]="42" />
                            </button>
                          }
                        </div>
                      }

                      @if (slot.source === 'AI') {
                        <p class="note soft">{{ t('layout.slots.aiHint') }}</p>
                        @if (slot.platform; as chosen) {
                          <app-slot-ai
                            [platform]="chosen"
                            [handle]="linkText(slot)"
                            [url]="slot.url"
                            [verified]="slotReady(slot)"
                            [link]="linkFor(chosen)"
                            (changed)="aiChanged.emit()"
                          />
                        }
                      } @else {
                        <app-image-picker
                          kind="cover"
                          [allowVideo]="slot.source === 'VIDEO'"
                          [placeholder]="t(slot.source === 'VIDEO' ? 'layout.slots.uploadVideo' : 'layout.slots.uploadImage')"
                          [value]="slot.mediaUrl"
                          (valueChange)="patchSlot(slot.id, { mediaUrl: $event })"
                        >
                          @if (slot.mediaUrl && closable()) {
                            <button type="button" class="btn btn-primary btn-sm slot-done" (click)="closed.emit()">{{ t('common.done') }}</button>
                          }
                        </app-image-picker>
                      }
                    </div>
                </div>
              }
            </div>
            @if (closable()) {
              <button type="button" class="studio-close" (click)="closed.emit()" [attr.aria-label]="t('common.close')" [attr.title]="t('common.close')">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
                </svg>
              </button>
            }
          </section>
          }
        </div>
      </app-premium-gate>
    </section>
  `,
  styleUrl: './layout-studio.scss',
})
export class LayoutStudio {
  readonly sections = input<StudioSection>('all');
  readonly grouped = computed(() => this.sections() === 'all' || this.sections() === 'page' || this.sections() === 'media');
  private readonly page = computed(() => this.sections() === 'all' || this.sections() === 'page');
  private readonly media = computed(() => this.sections() === 'all' || this.sections() === 'media');
  readonly showHero = computed(() => this.page() || this.sections() === 'hero');
  readonly showTitle = computed(() => this.page() || this.sections() === 'title');
  readonly showSlots = computed(() => this.media() || this.sections() === 'slots');
  readonly layout = input.required<PageLayout>();
  readonly background = input.required<PageBackground>();
  readonly accent = input('#0066FF');
  readonly links = input<PublicLink[]>([]);
  readonly taken = input<Platform[]>([]);
  readonly displayName = input('');
  readonly focusSlot = input<string | null>(null);
  readonly theme = input<Theme>('DARK');
  readonly activeModel = input<string | null>(null);
  readonly themeChange = output<Theme>();
  readonly layoutChange = output<PageLayout>();
  readonly backgroundChange = output<PageBackground>();
  readonly closable = input(false);
  readonly aiChanged = output<void>();
  readonly closed = output<void>();

  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly titlePresets = TITLE_PRESETS;
  readonly models = PAGE_PRESETS;
  readonly sources = SLOT_SOURCES;
  readonly platforms = PLATFORM_LIST;
  readonly freePlatforms = computed(() => {
    const taken = new Set(this.taken());
    return this.platforms.filter((platform) => !taken.has(platform.key) && platform.adult !== true);
  });

  private readonly linkDrafts = signal<Record<string, string>>({});
  private readonly checks = signal<Record<string, SlotCheck>>({});
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly linksApi = inject(LinksService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    this.blockPullToRefresh();
    this.destroyRef.onDestroy(() => {
      for (const timer of this.timers.values()) clearTimeout(timer);
      this.timers.clear();
    });
  }

  readonly activeLabel = computed(() => this.models.find((model) => model.id === this.activeModel())?.label ?? null);

  readonly titleSample = computed(() => this.layout().title.text.trim() || this.displayName().trim() || this.t('layout.title.sample'));
  readonly iconRadius = computed(() => {
    const shape = this.layout().icons.shape;
    if (shape === 'ROUND') return '999px';
    return shape === 'SQUARE' ? '8px' : '30%';
  });

  private blockPullToRefresh(): void {
    const el = this.host.nativeElement;
    let startX = 0;
    let startY = 0;
    const start = (event: TouchEvent): void => {
      const touch = event.touches[0];
      if (!touch) return;
      startX = touch.clientX;
      startY = touch.clientY;
    };
    const move = (event: TouchEvent): void => {
      const touch = event.touches[0];
      if (!touch || event.touches.length > 1 || !event.cancelable) return;
      if (!pullsPage(touch.clientX - startX, touch.clientY - startY, scrollOffsets(event.target, el.ownerDocument))) return;
      event.preventDefault();
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    this.destroyRef.onDestroy(() => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
    });
  }

  percent(value: number): string {
    return this.i18n.formatPercent(value);
  }

  upper(value: string): string {
    return value.toUpperCase();
  }

  platformName(platform: Platform): string {
    return PLATFORM_LIST.find((item) => item.key === platform)?.name ?? platform;
  }

  hasTrailer(platform: Platform): boolean {
    return this.links().some((link) => link.platform === platform && link.trailer);
  }

  linkFor(platform: Platform): PublicLink | null {
    return this.links().find((link) => link.platform === platform) ?? null;
  }

  checkOf(slot: MediaSlot): SlotCheck {
    return this.checks()[slot.id] ?? 'idle';
  }

  slotReady(slot: MediaSlot): boolean {
    if (slot.platform && !isVerifiable(slot.platform)) return Boolean(this.linkText(slot).trim());
    const state = this.checks()[slot.id];
    if (state) return state === 'ok';
    return Boolean(slot.url);
  }

  patchBackground(part: Partial<PageBackground>): void {
    this.backgroundChange.emit({ ...this.background(), ...part });
  }

  patchHero(part: Partial<PageLayout['hero']>): void {
    this.layoutChange.emit({ ...this.layout(), hero: { ...this.layout().hero, ...part } });
  }

  patchTitle(part: Partial<PageLayout['title']>): void {
    this.layoutChange.emit({ ...this.layout(), title: { ...this.layout().title, ...part } });
  }

  usesHandle(platform: Platform): boolean {
    return wantsHandle(platform);
  }

  prefixFor(platform: Platform): string {
    return wantsHandle(platform) ? handlePrefix(platform) : '';
  }

  linkLabel(platform: Platform): string {
    if (platform === 'EMAIL') return 'layout.icons.email';
    return wantsHandle(platform) ? 'layout.icons.handle' : 'layout.icons.url';
  }

  linkPlaceholder(platform: Platform): string {
    if (platform === 'EMAIL') return this.t('layout.icons.emailPlaceholder');
    if (wantsHandle(platform)) return this.t('layout.icons.handlePlaceholder');
    return platformMeta(platform).urlTemplate?.replace('{handle}', 'usuario') ?? 'https://';
  }

  linkText(slot: MediaSlot): string {
    const draft = this.linkDrafts()[slot.id];
    if (draft !== undefined) return draft;
    return slot.platform ? inputFromLink(slot.platform, slot.url) : '';
  }

  setLink(slot: MediaSlot, text: string): void {
    if (!slot.platform) return;
    this.linkDrafts.update((drafts) => ({ ...drafts, [slot.id]: text }));
    const url = linkFromInput(slot.platform, text);
    if (url !== slot.url) this.patchSlot(slot.id, { url });
    this.scheduleCheck(slot.id, slot.platform, text);
  }

  private scheduleCheck(id: string, platform: Platform, text: string): void {
    const pending = this.timers.get(id);
    if (pending) clearTimeout(pending);
    const value = text.trim();
    if (!value) {
      this.setCheck(id, 'idle');
      return;
    }
    if (!isVerifiable(platform)) {
      this.setCheck(id, 'idle');
      return;
    }
    this.setCheck(id, 'checking');
    this.timers.set(
      id,
      setTimeout(() => void this.runCheck(id, platform, value), LINK_CHECK_DELAY_MS),
    );
  }

  private async runCheck(id: string, platform: Platform, value: string): Promise<void> {
    this.timers.delete(id);
    const payload = wantsHandle(platform) ? { handle: value } : { url: linkFromInput(platform, value) ?? value };
    try {
      const result = await this.linksApi.check(platform, payload);
      if ((this.linkDrafts()[id] ?? '').trim() !== value) return;
      this.setCheck(id, linkCheckState(result.status, result.exists));
    } catch {
      if ((this.linkDrafts()[id] ?? '').trim() !== value) return;
      this.setCheck(id, 'blocked');
    }
  }

  private setCheck(id: string, state: SlotCheck): void {
    this.checks.update((current) => ({ ...current, [id]: state }));
  }

  pickNetwork(id: string, platform: Platform): void {
    this.dropDraft(id);
    this.patchSlot(id, { platform, url: null });
  }

  clearNetwork(id: string): void {
    this.dropDraft(id);
    this.patchSlot(id, { platform: null, url: null });
  }

  private dropDraft(id: string): void {
    this.linkDrafts.update((drafts) => {
      const { [id]: _gone, ...rest } = drafts;
      return rest;
    });
    const pending = this.timers.get(id);
    if (pending) clearTimeout(pending);
    this.timers.delete(id);
    this.checks.update((current) => {
      const { [id]: _done, ...rest } = current;
      return rest;
    });
  }

  patchSlot(id: string, part: Partial<MediaSlot>): void {
    const slots = this.layout().slots.map((slot) => (slot.id === id ? { ...slot, ...part } : slot));
    this.layoutChange.emit({ ...this.layout(), slots });
  }

}
