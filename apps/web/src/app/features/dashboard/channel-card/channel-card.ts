import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { animate, spring, stagger } from 'animejs';
import {
  GA4_PATTERN,
  GOOGLE_ADS_PATTERN,
  INTEREST_KEYS,
  META_PIXEL_PATTERN,
  OBJECTIVE_KEYS,
  trackedUrl,
  usesGoogleTags,
  usesMetaTags,
  type AdChannel,
  type AdObjective,
  type ChannelSettings,
} from '../../../core/ads/campaign';
import type { Platform } from '../../../core/api/api.types';
import { I18nService } from '../../../core/i18n/i18n.service';
import { MotionService } from '../../../core/motion/motion';
import { PlatformIcon } from '../../../shared/platform-icon/platform-icon';

@Component({
  selector: 'app-channel-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, PlatformIcon],
  template: `
    <div class="shell liquid-glass" [class.on]="active()" [class.open]="open()">
      <button
        type="button"
        class="head"
        [attr.aria-expanded]="open()"
        [attr.aria-label]="open() ? t('ads.collapse', { channel: name() }) : t('ads.expand', { channel: name() })"
        (click)="toggleOpen.emit()"
      >
        <span class="mark">
          @if (platform(); as logo) {
            <app-platform-icon [platform]="logo" [size]="34" />
          } @else {
            <span class="gads" aria-hidden="true">
              <svg viewBox="0 0 24 24" focusable="false">
                <rect x="2.5" y="8.4" width="15" height="7.2" rx="3.6" transform="rotate(-60 10 12)" fill="#FBBC04" />
                <rect x="6.5" y="8.4" width="15" height="7.2" rx="3.6" transform="rotate(60 14 12)" fill="#4285F4" />
                <circle cx="6.1" cy="17.9" r="3.5" fill="#34A853" />
              </svg>
            </span>
          }
        </span>
        <span class="opt-text">
          <strong>{{ name() }}</strong>
          <span class="micro soft">{{ summary() }}</span>
        </span>
        <span class="state" [class.on]="active()">{{ active() ? t('ads.on') : t('ads.off') }}</span>
        <span class="chev" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none"><path d="M6 9.5l6 6 6-6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </span>
      </button>

      <div class="body" #body [attr.inert]="open() ? null : ''">
        <div class="body-inner">
          <div class="row switch-row">
            <label class="toggle">
              <span class="switch">
                <input type="checkbox" [checked]="active()" (change)="toggleActive.emit()" />
                <span></span>
              </span>
              <span class="toggle-text">
                <strong>{{ t('ads.active') }}</strong>
                <span class="micro soft">{{ t('ads.activeHint') }}</span>
              </span>
            </label>
          </div>

          <div class="row">
            <p class="label">{{ t('ads.objective.title') }}</p>
            <div class="chips" role="radiogroup" [attr.aria-label]="t('ads.objective.title')">
              @for (option of objectives; track option) {
                <button
                  type="button"
                  role="radio"
                  class="chip"
                  [class.on]="settings().objective === option"
                  [attr.aria-checked]="settings().objective === option"
                  (click)="patch({ objective: option })"
                >
                  {{ t('ads.objective.' + option) }}
                </button>
              }
            </div>
          </div>

          <div class="row">
            <p class="label">{{ t('ads.audience.title') }}</p>
            <p class="micro soft">{{ t('ads.audience.hint', { channel: name() }) }}</p>
            <div class="chips" [attr.aria-label]="t('ads.audience.title')">
              @for (key of interests; track key) {
                <button
                  type="button"
                  class="chip"
                  [class.on]="settings().interests.includes(key)"
                  [attr.aria-pressed]="settings().interests.includes(key)"
                  (click)="toggleInterest(key)"
                >
                  {{ t('ads.interest.' + key) }}
                </button>
              }
            </div>
            <p class="micro soft">{{ t('ads.audience.selected', { count: settings().interests.length, total: interests.length }) }}</p>
          </div>

          <div class="row">
            <p class="label">{{ t('ads.tracking.title') }}</p>
            <p class="micro soft">{{ t('ads.tracking.hint') }}</p>

            <label class="toggle">
              <span class="switch">
                <input type="checkbox" [checked]="settings().utm" (change)="patch({ utm: !settings().utm })" />
                <span></span>
              </span>
              <span class="toggle-text">
                <strong>{{ t('ads.tracking.utm') }}</strong>
                <span class="micro soft">{{ t('ads.tracking.utmHint') }}</span>
              </span>
            </label>

            @if (settings().utm) {
              <div class="field">
                <label [attr.for]="id('campaign')">{{ t('ads.tracking.campaign') }}</label>
                <input
                  [attr.id]="id('campaign')"
                  type="text"
                  autocomplete="off"
                  [placeholder]="t('ads.tracking.campaignPlaceholder')"
                  [ngModel]="settings().utmCampaign"
                  (ngModelChange)="patch({ utmCampaign: $event })"
                />
              </div>
            }

            @if (google()) {
              <div class="field">
                <label [attr.for]="id('ga4')">{{ t('ads.tracking.ga4') }}</label>
                <input
                  [attr.id]="id('ga4')"
                  type="text"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="G-XXXXXXXXXX"
                  [ngModel]="settings().ga4"
                  (ngModelChange)="patch({ ga4: $event })"
                />
                <span class="micro soft">{{ ga4Invalid() ? t('ads.tracking.invalid') : t('ads.tracking.ga4Hint') }}</span>
              </div>
            }

            @if (channelKey() === 'GOOGLE_ADS') {
              <div class="field">
                <label [attr.for]="id('aw')">{{ t('ads.tracking.googleAds') }}</label>
                <input
                  [attr.id]="id('aw')"
                  type="text"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="AW-000000000"
                  [ngModel]="settings().googleAdsId"
                  (ngModelChange)="patch({ googleAdsId: $event })"
                />
                <span class="micro soft">{{ adsInvalid() ? t('ads.tracking.invalid') : t('ads.tracking.googleAdsHint') }}</span>
              </div>
            }

            @if (meta()) {
              <div class="field">
                <label [attr.for]="id('pixel')">{{ t('ads.tracking.meta') }}</label>
                <input
                  [attr.id]="id('pixel')"
                  type="text"
                  inputmode="numeric"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="000000000000000"
                  [ngModel]="settings().metaPixel"
                  (ngModelChange)="patch({ metaPixel: $event })"
                />
                <span class="micro soft">{{ pixelInvalid() ? t('ads.tracking.invalid') : t('ads.tracking.metaHint') }}</span>
              </div>
            }
          </div>

          <div class="row preview">
            <p class="label">{{ t('ads.preview.title') }}</p>
            <p class="dest">{{ preview() }}</p>
            <p class="micro soft">{{ t('ads.saved') }}</p>
          </div>
        </div>
      </div>
    </div>
  `,
  styleUrl: './channel-card.scss',
})
export class ChannelCard {
  readonly channelKey = input.required<AdChannel>();
  readonly name = input.required<string>();
  readonly platform = input<Platform | null>(null);
  readonly settings = input.required<ChannelSettings>();
  readonly destinationUrl = input('');
  readonly active = input(false);
  readonly open = input(false);
  readonly toggleOpen = output<void>();
  readonly toggleActive = output<void>();
  readonly settingsChange = output<ChannelSettings>();

  private readonly motion = inject(MotionService);
  private readonly bodyRef = viewChild<ElementRef<HTMLElement>>('body');
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly objectives = OBJECTIVE_KEYS;
  readonly interests = INTEREST_KEYS;

  readonly google = computed(() => usesGoogleTags(this.channelKey()));
  readonly meta = computed(() => usesMetaTags(this.channelKey()));
  readonly ga4Invalid = computed(() => {
    const value = this.settings().ga4.trim();
    return value.length > 0 && !GA4_PATTERN.test(value);
  });
  readonly adsInvalid = computed(() => {
    const value = this.settings().googleAdsId.trim();
    return value.length > 0 && !GOOGLE_ADS_PATTERN.test(value);
  });
  readonly pixelInvalid = computed(() => {
    const value = this.settings().metaPixel.trim();
    return value.length > 0 && !META_PIXEL_PATTERN.test(value);
  });
  readonly preview = computed(() => trackedUrl(this.destinationUrl(), this.channelKey(), this.settings()) || '—');
  readonly summary = computed(() => {
    const settings = this.settings();
    const objective = this.t('ads.objective.' + settings.objective);
    const audience = settings.interests.length > 0 ? this.t('ads.audience.short', { count: settings.interests.length }) : this.t('ads.audience.broad');
    return `${objective} · ${audience}`;
  });

  private first = true;

  constructor() {
    effect(() => {
      const open = this.open();
      const body = this.bodyRef()?.nativeElement;
      if (!body) return;
      if (this.first) {
        this.first = false;
        if (!open) return;
      }
      this.play(body, open);
    });
  }

  id(part: string): string {
    return `${this.channelKey().toLowerCase()}-${part}`;
  }

  patch(part: Partial<ChannelSettings>): void {
    this.settingsChange.emit({ ...this.settings(), ...part });
  }

  toggleInterest(key: string): void {
    const current = this.settings().interests;
    this.patch({ interests: current.includes(key) ? current.filter((item) => item !== key) : [...current, key] });
  }

  private play(body: HTMLElement, open: boolean): void {
    const inner = body.firstElementChild as HTMLElement | null;
    if (!inner) return;
    if (this.motion.reducedMotion()) {
      body.style.height = open ? 'auto' : '0px';
      inner.style.opacity = open ? '1' : '0';
      return;
    }
    const from = body.offsetHeight;
    if (open) {
      body.style.height = `${from}px`;
      const target = inner.offsetHeight;
      animate(body, {
        height: [from, target],
        duration: 820,
        ease: spring({ stiffness: 148, damping: 19 }),
        onComplete: () => {
          if (this.open()) body.style.height = 'auto';
        },
      });
      animate(inner, { opacity: [0, 1], duration: 420, ease: 'outQuad' });
      const rows = Array.from(inner.querySelectorAll('.row'));
      if (rows.length > 0) {
        animate(rows, { opacity: [0, 1], translateY: [22, 0], scale: [0.985, 1], duration: 700, delay: stagger(48, { start: 60 }), ease: 'outQuint' });
      }
    } else {
      animate(body, { height: [from, 0], duration: 460, ease: 'inOutQuad' });
      animate(inner, { opacity: [1, 0], duration: 300, ease: 'outQuad' });
    }
  }
}
