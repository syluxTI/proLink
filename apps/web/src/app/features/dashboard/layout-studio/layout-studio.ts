import { DOCUMENT } from '@angular/common';
import { placeAbove } from '../../../shared/motion/anchor-pop';
import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Platform, PublicLink, Theme } from '../../../core/api/api.types';
import type { PageBackground } from '../../../core/api/trailer.types';
import { I18nService } from '../../../core/i18n/i18n.service';
import {
  ICON_SHAPES,
  MAX_ICONS,
  SLOT_SOURCES,
  type MediaSlot,
  type PageLayout,
} from '../../../core/layout/page-layout';
import { PAGE_PRESETS, type PagePreset } from '../../../core/layout/page-presets';
import { TITLE_PRESETS } from '../../../core/layout/title-presets';
import { PLATFORM_LIST } from '../../../core/platforms/platforms';
import { BioBackground } from '../../../shared/bio-background/bio-background';
import { BrandTitle } from '../../../shared/brand-title/brand-title';
import { ImagePicker } from '../../../shared/image-picker/image-picker';
import { LiquidRange } from '../../../shared/liquid-range/liquid-range';
import { PlatformIcon } from '../../../shared/platform-icon/platform-icon';
import { PremiumGate } from '../../../shared/premium-gate/premium-gate';

export type StudioSection = 'all' | 'page' | 'media' | 'hero' | 'title' | 'slots' | 'icons';

const POP_W = 236;
const POP_H = 300;
const GLASS_BG = 'rgba(255,255,255,0.1)';
const SOLID_BG = '#FFFFFF';

@Component({
  selector: 'app-layout-studio',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, BioBackground, BrandTitle, ImagePicker, LiquidRange, PlatformIcon, PremiumGate],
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
                <div class="slot-card" [class.open]="openSlot() === slot.id">
                  <button type="button" class="slot-head" [attr.aria-expanded]="openSlot() === slot.id" (click)="toggleSlot(slot.id)">
                    <span class="slot-mark">
                      @if (slot.platform; as platform) {
                        <app-platform-icon [platform]="platform" [size]="30" [bg]="layout().icons.background" [fill]="layout().icons.fill" [radius]="iconRadius()" />
                      } @else {
                        <span class="spark" aria-hidden="true">✦</span>
                      }
                    </span>
                    <span class="slot-text">
                      <strong>{{ slot.platform ? platformName(slot.platform) : t('layout.slots.unset') }}</strong>
                      <span class="note soft">{{ t('layout.source.' + slot.source) }}</span>
                    </span>
                    <span class="chev" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none"><path d="M6 9.5l6 6 6-6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" /></svg>
                    </span>
                  </button>

                  @if (openSlot() === slot.id) {
                    <div class="slot-body">
                      <p class="label">{{ t('layout.slots.network') }}</p>
                      <div class="net-grid">
                        @for (platform of platforms; track platform.key) {
                          <button
                            type="button"
                            class="net"
                            [class.on]="slot.platform === platform.key"
                            [title]="platform.name"
                            [attr.aria-label]="platform.name"
                            (click)="patchSlot(slot.id, { platform: platform.key })"
                          >
                            <app-platform-icon [platform]="platform.key" [size]="30" />
                          </button>
                        }
                      </div>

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

                      @if (slot.source === 'AI') {
                        <p class="note soft">{{ t('layout.slots.aiHint') }}</p>
                        @if (slot.platform && !hasTrailer(slot.platform)) {
                          <button type="button" class="btn btn-glass btn-sm" (click)="generate.emit(slot)">{{ t('layout.slots.generate') }}</button>
                        }
                      } @else {
                        <app-image-picker
                          kind="cover"
                          [allowVideo]="slot.source === 'VIDEO'"
                          [placeholder]="t(slot.source === 'VIDEO' ? 'layout.slots.uploadVideo' : 'layout.slots.uploadImage')"
                          [value]="slot.mediaUrl"
                          (valueChange)="patchSlot(slot.id, { mediaUrl: $event })"
                        />
                      }
                    </div>
                  }
                </div>
              }
            </div>
          </section>
          }

          @if (showIcons()) {
          <section class="block">
            <header class="block-head">
              <p class="label">{{ t('layout.icons.title') }}</p>
              <span class="note soft">{{ t('layout.icons.hint') }}</span>
            </header>
            <div class="icon-row">
              @for (item of layout().icons.items; track $index) {
                <span class="icon-cell">
                  <button
                    type="button"
                    class="icon-shell"
                    [style.background]="layout().icons.background"
                    [style.border-radius]="iconRadius()"
                    [class.outlined]="layout().icons.outline"
                    [style.--shell-fill]="layout().icons.fill"
                    [attr.aria-expanded]="openIcon() === $index"
                    [attr.aria-label]="platformName(item.platform)"
                    (click)="toggleIcon($index, $event)"
                  >
                    <app-platform-icon [platform]="item.platform" [size]="26" [bg]="'transparent'" [fill]="layout().icons.fill" />
                  </button>
                  <button
                    type="button"
                    class="icon-drop"
                    [attr.aria-label]="t('layout.icons.remove', { network: platformName(item.platform) })"
                    (click)="removeIcon($index)"
                  >
                    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" /></svg>
                  </button>
                </span>
              }

              @if (layout().icons.items.length < maxIcons) {
                <button type="button" class="icon-add" [attr.aria-label]="t('layout.icons.add')" (click)="addIcon($event)">
                  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
                </button>
              }
            </div>

            <div
              class="icon-pop liquid-glass rich"
              #pop
              popover="auto"
              role="dialog"
              [attr.aria-label]="t('layout.icons.pick')"
              [style.--pop-x.px]="popX()"
              [style.--pop-y.px]="popY()"
              [class.above]="popAbove()"
              (toggle)="onPopToggle($event)"
            >
              @if (openItem(); as item) {
                <div class="pop-grid">
                  @for (platform of platforms; track platform.key) {
                    <button
                      type="button"
                      class="pop-net"
                      [class.on]="item.platform === platform.key"
                      [title]="platform.name"
                      [attr.aria-label]="platform.name"
                      (click)="setIconPlatform(openIcon()!, platform.key)"
                    >
                      <app-platform-icon [platform]="platform.key" [size]="22" />
                    </button>
                  }
                </div>
                <div class="field pop-url">
                  <label for="icon-url">{{ t('layout.icons.url') }}</label>
                  <input
                    id="icon-url"
                    type="url"
                    inputmode="url"
                    autocomplete="off"
                    spellcheck="false"
                    [placeholder]="placeholderFor(item.platform)"
                    [ngModel]="item.url"
                    (ngModelChange)="setIconUrl(openIcon()!, $event)"
                  />
                </div>
                <div class="pop-actions">
                  <button type="button" class="chip ghost" (click)="removeIcon(openIcon()!)">{{ t('common.remove') }}</button>
                  <button type="button" class="chip" (click)="closePop()">{{ t('common.done') }}</button>
                </div>
              }
            </div>

            <div class="duo-colors">
              <label class="color-chip">
                <span class="dot" [style.background]="layout().icons.background"></span>
                <span>{{ t('layout.icons.bg') }}</span>
                <input type="color" [value]="iconBgHex()" (input)="patchIcons({ background: $any($event.target).value.toUpperCase() })" />
              </label>
              <label class="color-chip">
                <span class="dot" [style.background]="layout().icons.fill"></span>
                <span>{{ t('layout.icons.fill') }}</span>
                <input type="color" [value]="layout().icons.fill" (input)="patchIcons({ fill: upper($any($event.target).value) })" />
              </label>
            </div>
            @if (layout().icons.items.length > 0) {
              <div class="chips shape-chips" role="radiogroup" [attr.aria-label]="t('layout.icons.shape')">
                @for (shape of shapes; track shape) {
                  <button
                    type="button"
                    role="radio"
                    class="chip"
                    [class.on]="layout().icons.shape === shape"
                    [attr.aria-checked]="layout().icons.shape === shape"
                    (click)="patchIcons({ shape })"
                  >
                    {{ t('layout.shape.' + shape) }}
                  </button>
                }
              </div>
              <div class="chips extra-chips">
                <button
                  type="button"
                  class="chip toggle"
                  [class.on]="layout().icons.outline"
                  [attr.aria-pressed]="layout().icons.outline"
                  (click)="toggleOutline()"
                >
                  {{ t('layout.icons.outline') }}
                </button>
                <button
                  type="button"
                  class="chip toggle"
                  [class.on]="glassOn()"
                  [attr.aria-pressed]="glassOn()"
                  (click)="toggleGlass()"
                >
                  {{ t('layout.icons.glass') }}
                </button>
              </div>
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
  readonly showIcons = computed(() => this.media() || this.sections() === 'icons');
  readonly layout = input.required<PageLayout>();
  readonly background = input.required<PageBackground>();
  readonly accent = input('#0066FF');
  readonly links = input<PublicLink[]>([]);
  readonly displayName = input('');
  readonly focusSlot = input<string | null>(null);
  readonly theme = input<Theme>('DARK');
  readonly activeModel = input<string | null>(null);
  readonly themeChange = output<Theme>();
  readonly layoutChange = output<PageLayout>();
  readonly backgroundChange = output<PageBackground>();
  readonly generate = output<MediaSlot>();

  private readonly popRef = viewChild<ElementRef<HTMLElement>>('pop');
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly titlePresets = TITLE_PRESETS;
  readonly models = PAGE_PRESETS;
  readonly shapes = ICON_SHAPES;
  readonly sources = SLOT_SOURCES;
  readonly platforms = PLATFORM_LIST;
  readonly maxIcons = MAX_ICONS;

  readonly openSlot = signal<string | null>(null);
  readonly openIcon = signal<number | null>(null);
  private readonly document = inject(DOCUMENT);
  readonly popX = signal(0);
  readonly popY = signal(0);
  readonly popAbove = signal(false);
  private anchor: DOMRect | null = null;
  readonly openItem = computed(() => {
    const index = this.openIcon();
    return index === null ? null : (this.layout().icons.items[index] ?? null);
  });

  constructor() {
    effect(() => {
      const id = this.focusSlot();
      if (id) this.openSlot.set(id);
    });
  }

  readonly activeLabel = computed(() => this.models.find((model) => model.id === this.activeModel())?.label ?? null);

  readonly titleSample = computed(() => this.layout().title.text.trim() || this.displayName().trim() || this.t('layout.title.sample'));
  readonly iconRadius = computed(() => {
    const shape = this.layout().icons.shape;
    if (shape === 'ROUND') return '999px';
    return shape === 'SQUARE' ? '8px' : '30%';
  });
  readonly glassOn = computed(() => this.layout().icons.background.replace(/\s+/g, '').toLowerCase() === GLASS_BG);
  readonly iconBgHex = computed(() => {
    const value = this.layout().icons.background;
    return /^#[0-9a-f]{6}$/i.test(value) ? value : '#FFFFFF';
  });
  readonly previewPlatforms = computed<Platform[]>(() => {
    const fromLinks = this.links()
      .map((link) => link.platform)
      .slice(0, 5);
    return fromLinks.length > 0 ? fromLinks : ['INSTAGRAM', 'YOUTUBE', 'TIKTOK', 'WHATSAPP'];
  });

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

  patchBackground(part: Partial<PageBackground>): void {
    this.backgroundChange.emit({ ...this.background(), ...part });
  }

  patchHero(part: Partial<PageLayout['hero']>): void {
    this.layoutChange.emit({ ...this.layout(), hero: { ...this.layout().hero, ...part } });
  }

  patchTitle(part: Partial<PageLayout['title']>): void {
    this.layoutChange.emit({ ...this.layout(), title: { ...this.layout().title, ...part } });
  }

  patchIcons(part: Partial<PageLayout['icons']>): void {
    this.layoutChange.emit({ ...this.layout(), icons: { ...this.layout().icons, ...part } });
  }

  toggleOutline(): void {
    this.patchIcons({ outline: !this.layout().icons.outline });
  }

  toggleGlass(): void {
    this.patchIcons({ background: this.glassOn() ? SOLID_BG : GLASS_BG });
  }

  toggleSlot(id: string): void {
    this.openSlot.update((current) => (current === id ? null : id));
  }

  toggleIcon(index: number, event: MouseEvent): void {
    if (this.openIcon() === index) {
      this.closePop();
      return;
    }
    this.anchorPop(event);
    this.openIcon.set(index);
    this.showPop();
  }

  addIcon(event: MouseEvent): void {
    const items = [...this.layout().icons.items, { platform: 'INSTAGRAM' as Platform, url: '' }];
    this.patchIcons({ items });
    this.anchorPop(event);
    this.openIcon.set(items.length - 1);
    this.showPop();
  }

  closePop(): void {
    this.openIcon.set(null);
    const pop = this.popRef()?.nativeElement;
    try {
      if (pop?.matches(':popover-open')) pop.hidePopover();
    } catch {
      return;
    }
  }

  onPopToggle(event: Event): void {
    if ((event as ToggleEvent).newState === 'closed') this.openIcon.set(null);
  }

  private anchorPop(event: MouseEvent): void {
    const target = event.currentTarget as HTMLElement | null;
    if (!target) return;
    this.anchor = target.getBoundingClientRect();
    this.placePop();
  }

  private placePop(): void {
    const anchor = this.anchor;
    if (!anchor) return;
    const view = this.document.defaultView;
    if (!view) return;
    const pop = this.popRef()?.nativeElement;
    const lugar = placeAbove(
      anchor,
      pop?.offsetWidth || POP_W,
      pop?.offsetHeight || POP_H,
      view.innerWidth,
      view.innerHeight,
    );
    this.popAbove.set(lugar.above);
    this.popX.set(lugar.x);
    this.popY.set(lugar.y);
  }

  private showPop(): void {
    const pop = this.popRef()?.nativeElement;
    try {
      if (pop && !pop.matches(':popover-open')) pop.showPopover();
    } catch {
      return;
    }
    this.document.defaultView?.requestAnimationFrame(() => this.placePop());
  }

  setIconPlatform(index: number, platform: Platform): void {
    const items = this.layout().icons.items.map((item, i) => (i === index ? { ...item, platform } : item));
    this.patchIcons({ items });
  }

  setIconUrl(index: number, url: string): void {
    const items = this.layout().icons.items.map((item, i) => (i === index ? { ...item, url } : item));
    this.patchIcons({ items });
  }

  removeIcon(index: number): void {
    this.closePop();
    this.patchIcons({ items: this.layout().icons.items.filter((_, i) => i !== index) });
  }

  placeholderFor(platform: Platform): string {
    return PLATFORM_LIST.find((item) => item.key === platform)?.urlTemplate?.replace('{handle}', 'usuario') ?? 'https://';
  }

  patchSlot(id: string, part: Partial<MediaSlot>): void {
    const slots = this.layout().slots.map((slot) => (slot.id === id ? { ...slot, ...part } : slot));
    this.layoutChange.emit({ ...this.layout(), slots });
  }

}
