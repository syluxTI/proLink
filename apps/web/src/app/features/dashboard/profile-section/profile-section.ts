import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  AD_COPY_MAX,
  AD_LANGUAGE_KEYS,
  AGE_STEPS,
  CHANNEL_KEYS,
  RADIUS_STEPS,
  channelFromSettings,
  defaultSettings,
  fromDateInput,
  normalizeSettings,
  settingsFromChannel,
  toDateInput,
  type AdChannel,
  type ChannelSettings,
} from '../../../core/ads/campaign';
import type { Link, Platform, PublicLink } from '../../../core/api/api.types';
import { ApiErrorService } from '../../../core/api/api-errors';
import { BillingService } from '../../../core/api/billing.service';
import { CampaignsService } from '../../../core/api/campaigns.service';
import type { Campaign } from '../../../core/api/campaigns.types';
import type { BillingOverview } from '../../../core/api/billing.types';
import { PlanTextService } from '../../../core/api/plan-text';
import { ReferralsService } from '../../../core/api/referrals.service';
import type { ReferralOverview } from '../../../core/api/referrals.types';
import { AuthService } from '../../../core/auth/auth.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { LocalizedRoutes } from '../../../core/i18n/localized-routes';
import { PlatformTextService } from '../../../core/platforms/platform-text';
import { MagneticDirective } from '../../../shared/motion/magnetic.directive';
import { LiquidRange } from '../../../shared/liquid-range/liquid-range';
import { MiniScreen } from '../../../shared/mini-screen/mini-screen';
import { ChannelCard } from '../channel-card/channel-card';
import { CreditSheet } from '../credit-sheet/credit-sheet';

interface ChannelOption {
  key: AdChannel;
  name: string;
  platform: Platform | null;
}

interface VideoOption {
  link: Link;
  tile: PublicLink;
  name: string;
  headline: string;
}

const FALLBACK_REWARD_CENTS = 2000;
const SAVE_DEBOUNCE_MS = 700;
const REWARD_PLAN = 'MONTHLY';
const REACH_PER_BRL = 150;

function estimatedReach(cents: number): number {
  return Math.round(((cents / 100) * REACH_PER_BRL) / 100) * 100;
}

@Component({
  selector: 'app-profile-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, MagneticDirective, LiquidRange, MiniScreen, ChannelCard, CreditSheet],
  template: `
    <div class="stack" [class.split]="!loading() && onFreePlan()">
      <section class="card identity">
        @if (avatarUrl()) {
          <img class="avatar" [src]="avatarUrl()" alt="" referrerpolicy="no-referrer" />
        } @else {
          <span class="avatar initials" aria-hidden="true">{{ initials() }}</span>
        }
        <div class="identity-text">
          <p class="eyebrow">{{ t('account.eyebrow') }}</p>
          <h2>{{ displayName() || t('account.fallbackName') }}</h2>
          <span class="muted">{{ email() }}</span>
        </div>
      </section>

      @if (loading()) {
        <div class="loading" [attr.aria-busy]="true" [attr.aria-label]="t('common.loading')"><span class="spinner"></span></div>
      } @else {
        @if (loadError(); as message) {
          <p class="warn-box" role="alert">{{ message }}</p>
        }

        <div class="duo">
          <section class="card plan">
            <span class="micro">{{ statusLabel() }}</span>
            <div class="plan-top">
              <p class="plan-name">{{ planName() }}</p>
              <span class="badge" [class.trial]="trialing()">{{ trialing() ? t('account.trial') : statusLabel() }}</span>
            </div>
            @if (trialing()) {
              <div class="bar" aria-hidden="true"><i [style.width.%]="trialProgress()"></i></div>
              <p class="micro soft">
                {{ t('account.trialRemaining', { count: daysLeft(), date: i18n.formatDate(periodEnd(), 'medium') }) }}
              </p>
            } @else if (periodEnd(); as end) {
              <p class="micro soft">{{ t('account.validUntil', { date: i18n.formatDate(end, 'medium') }) }}</p>
            }
            <a [routerLink]="urls.billing()" class="btn btn-glass btn-sm">{{ t('account.manage') }}</a>
          </section>

          @if (!onFreePlan()) {
            <section class="card credit">
              <span class="micro">{{ t('account.credit') }}</span>
              <p class="credit-value">{{ creditLabel() }}</p>
              <div class="bar" aria-hidden="true"><i [style.width.%]="creditProgress()"></i></div>
              <p class="micro soft">
                @if (pendingCents() > 0) {
                  {{ t('account.creditPending', { count: pendingCount(), amount: pendingLabel() }) }}
                } @else if (creditCents() > 0) {
                  {{ t('account.creditAvailable') }}
                } @else {
                  {{ t('account.creditEmpty', { amount: rewardLabel() }) }}
                }
              </p>

              <div class="credit-invite">
                <span class="ref-url">{{ inviteUrl() || '—' }}</span>
                <div class="ref-actions">
                  <button type="button" class="btn btn-glass btn-sm" [disabled]="!referral()" (click)="copyReferral()">
                    {{ copied() ? t('common.copied') : t('account.referral.title') }}
                  </button>
                  @if (canShare()) {
                    <button type="button" class="btn btn-primary btn-sm" [disabled]="!referral()" (click)="shareReferral()">{{ t('common.share') }}</button>
                  }
                </div>
              </div>
            </section>
          }
        </div>

        @if (onFreePlan()) {
          <section class="group">
            <div class="reach liquid-glass">
              <span class="reach-mark" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none">
                  <path d="M4 9.2v5.6a1 1 0 0 0 1 1h2.6l6.1 3.8a1 1 0 0 0 1.5-.85V4.25a1 1 0 0 0-1.5-.86L7.6 7.2H5a1 1 0 0 0-1 1z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
                  <path d="M18.4 8.4a5 5 0 0 1 0 7.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
                </svg>
              </span>
              <div class="reach-text">
                <p class="eyebrow">{{ t('account.credit') }} · {{ creditLabel() }}</p>
                <h3>{{ t('account.reach.title', { people: reachLabel() }) }}</h3>
                <p class="muted small">
                  {{ t('account.reach.text', { plan: rewardPlanName(), price: targetLabel(), amount: rewardLabel(), people: reachLabel() }) }}
                </p>
                <div class="reach-bar" aria-hidden="true"><i [style.width.%]="minimumProgress()"></i></div>
                <p class="micro soft">{{ t('account.reach.progress', { current: creditLabel(), target: minimumLabel() }) }}</p>
                <div class="reach-actions">
                  <button type="button" class="btn btn-primary btn-sm" (click)="openCredits()">{{ t('account.reach.buy') }}</button>
                  <button type="button" class="btn btn-glass btn-sm" [disabled]="!referral()" (click)="copyReferral()">
                    {{ copied() ? t('common.copied') : t('account.reach.cta') }}
                  </button>
                </div>
              </div>
            </div>
          </section>
        }

        @if (onFreePlan()) {
        <section class="group referral">
          <div class="group-head">
            <h3>{{ t('account.referral.title') }}</h3>
            <span class="muted small">{{ t('account.referral.hint', { amount: rewardLabel(), price: targetLabel() }) }}</span>
          </div>
          <div class="ref-link liquid-glass">
            <span class="ref-url">{{ inviteUrl() || '—' }}</span>
            <div class="ref-actions">
              <button type="button" class="btn btn-glass btn-sm" [disabled]="!referral()" (click)="copyReferral()">
                {{ copied() ? t('common.copied') : t('common.copy') }}
              </button>
              @if (canShare()) {
                <button type="button" class="btn btn-primary btn-sm" [disabled]="!referral()" (click)="shareReferral()">{{ t('common.share') }}</button>
              }
            </div>
          </div>
          <div class="ref-stats">
            <div class="stat">
              <strong>{{ referral()?.counts?.visits ?? 0 }}</strong>
              <span class="micro soft">{{ t('account.referral.visits') }}</span>
            </div>
            <div class="stat">
              <strong>{{ referral()?.counts?.joined ?? 0 }}</strong>
              <span class="micro soft">{{ t('account.referral.joined') }}</span>
            </div>
            <div class="stat on">
              <strong>{{ referral()?.counts?.converted ?? 0 }}</strong>
              <span class="micro soft">{{ t('account.referral.converted') }}</span>
            </div>
          </div>
        </section>
        }

        @if (canBroadcast()) {
        <section class="group">
          <div class="group-head">
            <h3>{{ t('account.channels.title') }}</h3>
            <span class="muted small">{{ t('account.channels.hint') }}</span>
          </div>
          <div class="channels">
            @for (channel of channels; track channel.key) {
              <app-channel-card
                [channelKey]="channel.key"
                [name]="channel.name"
                [platform]="channel.platform"
                [settings]="settingsFor(channel.key)"
                [destinationUrl]="pageUrl()"
                [active]="isChannelOn(channel.key)"
                [open]="openChannel() === channel.key"
                (toggleOpen)="toggleChannelPanel(channel.key)"
                (toggleActive)="toggleChannel(channel.key)"
                (settingsChange)="updateSettings(channel.key, $event)"
              />
            }
          </div>

          <div class="brief liquid-glass">
            <div class="brief-head">
              <p class="eyebrow">{{ t('campaign.brief.title') }}</p>
              <span class="muted small">{{ t('campaign.brief.hint') }}</span>
            </div>

            <div class="brief-grid">
              <div class="field">
                <label for="brief-city">{{ t('campaign.brief.city') }}</label>
                <input
                  id="brief-city"
                  type="text"
                  autocomplete="off"
                  [disabled]="!editableCampaign()"
                  [placeholder]="t('campaign.brief.cityPlaceholder')"
                  [ngModel]="city()"
                  (ngModelChange)="setCity($event)"
                />
              </div>

              <div class="field">
                <label for="brief-radius">{{ t('campaign.brief.radius') }}</label>
                <select id="brief-radius" [disabled]="!editableCampaign()" [ngModel]="radiusKm()" (ngModelChange)="setRadius($event)">
                  <option [ngValue]="null">{{ t('campaign.brief.radiusEmpty') }}</option>
                  @for (step of radiusSteps; track step) {
                    <option [ngValue]="step">{{ t('campaign.brief.radiusOption', { count: step }) }}</option>
                  }
                </select>
              </div>

              <div class="field wide">
                <label for="brief-region">{{ t('campaign.brief.region') }}</label>
                <input
                  id="brief-region"
                  type="text"
                  autocomplete="off"
                  [disabled]="!editableCampaign()"
                  [placeholder]="t('campaign.brief.regionPlaceholder')"
                  [ngModel]="region()"
                  (ngModelChange)="setRegion($event)"
                />
                <span class="micro soft">{{ t('campaign.brief.regionHint') }}</span>
              </div>

              <div class="field">
                <label for="brief-language">{{ t('campaign.brief.language') }}</label>
                <select id="brief-language" [disabled]="!editableCampaign()" [ngModel]="language()" (ngModelChange)="setLanguage($event)">
                  <option [ngValue]="null">{{ t('campaign.brief.languageEmpty') }}</option>
                  @for (code of languages; track code) {
                    <option [ngValue]="code">{{ t('ads.language.' + code) }}</option>
                  }
                </select>
              </div>

              <div class="field">
                <label for="brief-age-min">{{ t('campaign.brief.age') }}</label>
                <div class="pair">
                  <select id="brief-age-min" [disabled]="!editableCampaign()" [ngModel]="ageMin()" (ngModelChange)="setAgeMin($event)">
                    <option [ngValue]="null">{{ t('campaign.brief.ageFrom') }}</option>
                    @for (age of ageSteps; track age) {
                      <option [ngValue]="age">{{ ageLabel(age) }}</option>
                    }
                  </select>
                  <select
                    [disabled]="!editableCampaign()"
                    [attr.aria-label]="t('campaign.brief.ageTo')"
                    [ngModel]="ageMax()"
                    (ngModelChange)="setAgeMax($event)"
                  >
                    <option [ngValue]="null">{{ t('campaign.brief.ageTo') }}</option>
                    @for (age of ageSteps; track age) {
                      <option [ngValue]="age">{{ ageLabel(age) }}</option>
                    }
                  </select>
                </div>
              </div>

              <div class="field">
                <label for="brief-starts">{{ t('campaign.brief.startsAt') }}</label>
                <input id="brief-starts" type="date" [disabled]="!editableCampaign()" [ngModel]="startsAt()" (ngModelChange)="setStartsAt($event)" />
              </div>

              <div class="field">
                <label for="brief-ends">{{ t('campaign.brief.endsAt') }}</label>
                <input id="brief-ends" type="date" [disabled]="!editableCampaign()" [ngModel]="endsAt()" (ngModelChange)="setEndsAt($event)" />
                <span class="micro soft">{{ t('campaign.brief.periodHint') }}</span>
              </div>

              <div class="field wide">
                <label for="brief-copy">{{ t('campaign.brief.copy') }}</label>
                <textarea
                  id="brief-copy"
                  rows="3"
                  [maxlength]="copyMax"
                  [disabled]="!editableCampaign() || aiCopyAllowed()"
                  [placeholder]="t('campaign.brief.copyPlaceholder')"
                  [ngModel]="adCopy()"
                  (ngModelChange)="setAdCopy($event)"
                ></textarea>
                <span class="micro soft">{{ t('campaign.brief.copyCount', { count: adCopy().length, total: copyMax }) }}</span>
              </div>
            </div>

            <label class="toggle">
              <span class="switch">
                <input type="checkbox" [checked]="aiCopyAllowed()" [disabled]="!editableCampaign()" (change)="toggleAiCopy()" />
                <span></span>
              </span>
              <span class="toggle-text">
                <strong>{{ t('campaign.brief.ai') }}</strong>
                <span class="micro soft">{{ t('campaign.brief.aiHint') }}</span>
              </span>
            </label>
          </div>

          <div class="brief liquid-glass">
            <div class="brief-head">
              <p class="eyebrow">{{ t('campaign.authorization.title') }}</p>
              <span class="muted small">{{ authorizationText() }}</span>
            </div>
            <p class="muted small">{{ authorizationPlatforms() }}</p>

            @if (authorizationStale()) {
              <p class="warn-box" role="alert">{{ t('campaign.authorization.outdated') }}</p>
            }

            <label class="toggle">
              <span class="switch">
                <input
                  type="checkbox"
                  [checked]="authorized()"
                  [disabled]="!editableCampaign() || authorizing()"
                  (change)="toggleAuthorization()"
                />
                <span></span>
              </span>
              <span class="toggle-text">
                <strong>{{ t('campaign.authorization.accept') }}</strong>
                <span class="micro soft">{{ acceptedLabel() || t('campaign.authorization.pending') }}</span>
              </span>
            </label>
          </div>

          <div class="budget liquid-glass">
            <div class="budget-head">
              <div>
                <p class="eyebrow">{{ t('campaign.budget.title') }}</p>
                <p class="budget-value">{{ budgetLabel() }}</p>
                <p class="micro soft">{{ t('campaign.budget.reach', { people: budgetReach() }) }}</p>
              </div>
              <span class="status" [class.live]="campaignStatus() === 'RUNNING'" [class.review]="campaignStatus() === 'REVIEW'">
                {{ t('campaign.status.' + campaignStatus()) }}
              </span>
            </div>

            @if (editableCampaign()) {
              <label class="range">
                <span>{{ t('campaign.budget.hint', { min: i18n.formatCurrency(campaignMinimum()), max: i18n.formatCurrency(budgetCeiling()) }) }}</span>
                <app-liquid-range
                  [min]="0"
                  [max]="budgetCeiling()"
                  [step]="500"
                  [value]="budgetCents()"
                  [ariaLabel]="t('campaign.budget.title')"
                  (valueChange)="setBudget($event)"
                />
              </label>
            } @else {
              <p class="micro soft">{{ t('campaign.held', { amount: i18n.formatCurrency(campaign()?.heldCents ?? 0) }) }}</p>
            }

            @if (campaign()?.reviewNote; as note) {
              <p class="warn-box" role="alert">{{ note }}</p>
            }
            @if (campaignError(); as message) {
              <p class="warn-box" role="alert">{{ message }}</p>
            }

            @if (editableCampaign() && !canSubmit()) {
              <p class="micro soft">{{ t('campaign.brief.incomplete') }}</p>
            }

            <div class="budget-actions">
              @if (editableCampaign()) {
                <button type="button" class="btn btn-primary btn-sm" [disabled]="!canSubmit() || submitting()" (click)="submitCampaign()">
                  {{ submitting() ? t('campaign.submitting') : t('campaign.submit') }}
                </button>
              } @else if (campaignStatus() === 'REVIEW' || campaignStatus() === 'SCHEDULED') {
                <button type="button" class="btn btn-secondary btn-sm" [disabled]="submitting()" (click)="withdrawCampaign()">
                  {{ t('campaign.withdraw') }}
                </button>
              }
              <span class="micro soft">{{ saving() ? t('campaign.saving') : t('campaign.saved') }}</span>
            </div>
          </div>

          <p class="muted small">{{ t('account.urlLabel') }} · <span class="url">{{ pageUrl() }}</span></p>
        </section>
        } @else if (!onFreePlan()) {
          <section class="group locked-reach">
            <div class="reach liquid-glass">
              <span class="reach-mark" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none">
                  <path d="M4 9.2v5.6a1 1 0 0 0 1 1h2.6l6.1 3.8a1 1 0 0 0 1.5-.85V4.25a1 1 0 0 0-1.5-.86L7.6 7.2H5a1 1 0 0 0-1 1z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
                  <path d="M18.4 8.4a5 5 0 0 1 0 7.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
                </svg>
              </span>
              <div class="reach-text">
                <p class="eyebrow">{{ t('account.reach.eyebrow') }}</p>
                <h3>{{ t('account.reach.title', { people: reachLabel() }) }}</h3>
                <p class="muted small">
                  {{ t('account.reach.text', { plan: rewardPlanName(), price: targetLabel(), amount: rewardLabel(), people: reachLabel() }) }}
                </p>
                <div class="reach-bar" aria-hidden="true"><i [style.width.%]="minimumProgress()"></i></div>
                <p class="micro soft">{{ t('account.reach.progress', { current: creditLabel(), target: minimumLabel() }) }}</p>
                <div class="reach-actions">
                  <button type="button" class="btn btn-primary btn-sm" [disabled]="!referral()" (click)="copyReferral()">
                    {{ copied() ? t('common.copied') : t('account.reach.cta') }}
                  </button>
                  @if (canShare()) {
                    <button type="button" class="btn btn-glass btn-sm" [disabled]="!referral()" (click)="shareReferral()">{{ t('common.share') }}</button>
                  }
                </div>
              </div>
            </div>
          </section>
        }

        <section class="group">
          <div class="group-head">
            <h3>{{ t('account.video.title') }}</h3>
            <span class="muted small">
              @if (videos().length > 0) {
                {{ t('account.video.hintReady') }}
              } @else {
                {{ t('account.video.hintEmpty') }}
              }
            </span>
          </div>
          @if (videos().length > 0) {
            <div class="videos">
              @for (video of videos(); track video.link.id) {
                <button type="button" class="video liquid-glass" [class.on]="videoLinkId() === video.link.id" [attr.aria-pressed]="videoLinkId() === video.link.id" (click)="pickVideo(video.link.id)">
                  <span class="thumb"><app-mini-screen [link]="video.tile" [playing]="videoLinkId() === video.link.id" /></span>
                  <span class="opt-text">
                    <strong>{{ video.name }}</strong>
                    <span class="micro soft">{{ video.headline }}</span>
                  </span>
                </button>
              }
            </div>
          }
          <button type="button" class="ai liquid-glass" (click)="createVideo.emit()" appMagnetic [magneticStrength]="0.14">
            <span class="ai-spark" aria-hidden="true">✦</span>
            <span class="opt-text">
              <strong>{{ t('account.video.ai') }}</strong>
              <span class="micro soft">{{ t('account.video.aiHint') }}</span>
            </span>
          </button>
        </section>
      }

      <div class="foot">
        <button type="button" class="btn btn-secondary" (click)="back.emit()">{{ t('dashboard.backToPanel') }}</button>
        <button type="button" class="btn btn-danger" (click)="auth.logout()">{{ t('account.logout') }}</button>
      </div>
    </div>

    @if (creditsOpen()) {
      <app-credit-sheet
        [packs]="creditPacks()"
        [reachPerBrl]="reachPerBrl()"
        [channels]="creditChannels()"
        (close)="creditsOpen.set(false)"
        (credited)="refreshCredit()"
      />
    }
  `,
  styleUrl: './profile-section.scss',
})
export class ProfileSection {
  readonly links = input.required<Link[]>();
  readonly pageUrl = input.required<string>();
  readonly displayName = input('');
  readonly avatarUrl = input<string | null>(null);
  readonly back = output<void>();
  readonly createVideo = output<void>();

  readonly auth = inject(AuthService);
  private readonly billing = inject(BillingService);
  private readonly document = inject(DOCUMENT);
  private readonly errors = inject(ApiErrorService);
  private readonly platformText = inject(PlatformTextService);
  private readonly planText = inject(PlanTextService);
  private readonly referrals = inject(ReferralsService);
  private readonly campaigns = inject(CampaignsService);
  private campaignTimer: ReturnType<typeof setTimeout> | null = null;
  readonly i18n = inject(I18nService);
  readonly urls = inject(LocalizedRoutes);
  readonly t = this.i18n.t;

  readonly channels: ChannelOption[] = [
    { key: 'GOOGLE_ADS', name: 'Google Ads', platform: null },
    { key: 'YOUTUBE', name: 'YouTube', platform: 'YOUTUBE' },
    { key: 'INSTAGRAM', name: 'Instagram', platform: 'INSTAGRAM' },
    { key: 'FACEBOOK', name: 'Facebook', platform: 'FACEBOOK' },
  ];

  readonly overview = signal<BillingOverview | null>(null);
  readonly referral = signal<ReferralOverview | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly copied = signal(false);

  readonly selectedChannels = signal<AdChannel[]>([]);
  readonly videoLinkId = signal<string | null>(null);
  readonly channelSettings = signal<Partial<Record<AdChannel, ChannelSettings>>>({});
  readonly openChannel = signal<AdChannel | null>(null);
  readonly campaign = signal<Campaign | null>(null);
  readonly budgetCents = signal(0);
  readonly saving = signal(false);
  readonly submitting = signal(false);
  readonly campaignError = signal<string | null>(null);

  readonly languages = AD_LANGUAGE_KEYS;
  readonly ageSteps = AGE_STEPS;
  readonly radiusSteps = RADIUS_STEPS;
  readonly copyMax = AD_COPY_MAX;

  readonly city = signal('');
  readonly region = signal('');
  readonly radiusKm = signal<number | null>(null);
  readonly language = signal<string | null>(null);
  readonly ageMin = signal<number | null>(null);
  readonly ageMax = signal<number | null>(null);
  readonly adCopy = signal('');
  readonly aiCopyAllowed = signal(false);
  readonly startsAt = signal('');
  readonly endsAt = signal('');
  readonly authorizing = signal(false);

  readonly email = computed(() => this.auth.user()?.email ?? '');
  readonly initials = computed(() => {
    const parts = (this.displayName() || this.email())
      .trim()
      .split(/[\s@.]+/)
      .filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '·';
  });

  private readonly subscription = computed(() => this.overview()?.subscription ?? null);
  readonly planName = computed(() => {
    const subscription = this.subscription();
    return subscription ? this.planText.name(subscription.plan, subscription.planName) : '—';
  });
  readonly trialing = computed(() => this.subscription()?.status === 'TRIALING');
  readonly daysLeft = computed(() => Math.max(0, this.subscription()?.daysLeft ?? 0));
  readonly periodEnd = computed(() => this.subscription()?.currentPeriodEnd ?? null);

  readonly statusLabel = computed(() => {
    const status = this.subscription()?.status;
    return status ? this.t(`billing.status.${status}`) : this.t('account.status.default');
  });

  readonly trialProgress = computed(() => {
    const total = this.overview()?.plans.find((plan) => plan.code === 'FREE_TRIAL')?.durationDays ?? 30;
    return Math.min(100, Math.max(0, (this.daysLeft() / total) * 100));
  });

  readonly creditCents = computed(() => this.referral()?.creditCents ?? 0);
  readonly creditLabel = computed(() => this.i18n.formatCurrency(this.creditCents()));
  readonly pendingCents = computed(() => this.referral()?.pendingCents ?? 0);
  readonly pendingCount = computed(() => this.referral()?.counts.joined ?? 0);
  readonly pendingLabel = computed(() => this.i18n.formatCurrency(this.pendingCents()));
  readonly rewardCents = computed(() => this.referral()?.rewardCents ?? 2000);
  readonly rewardLabel = computed(() => this.i18n.formatCurrency(this.rewardCents()));
  readonly targetLabel = computed(() => this.i18n.formatCurrency(this.referral()?.targetPriceCents ?? 2700));
  readonly inviteUrl = computed(() => {
    const code = this.referral()?.code;
    return code ? this.urls.absolute('invite', code) : '';
  });
  readonly shareText = computed(() => this.t('account.referral.shareText', { url: this.inviteUrl() }));
  readonly creditProgress = computed(() => {
    const credit = this.creditCents();
    const pending = this.pendingCents();
    if (credit + pending === 0) return 0;
    return Math.min(100, Math.max(8, (credit / (credit + pending)) * 100));
  });
  readonly canShare = computed(() => typeof this.document.defaultView?.navigator?.share === 'function');
  readonly minimumCents = computed(() => this.referral()?.rewardCents ?? FALLBACK_REWARD_CENTS);
  readonly minimumLabel = computed(() => this.i18n.formatCurrency(this.minimumCents()));
  readonly canBroadcast = computed(() => this.creditCents() >= this.minimumCents());
  readonly minimumProgress = computed(() => Math.min(100, (this.creditCents() / Math.max(1, this.minimumCents())) * 100));
  readonly reachLabel = computed(() => this.i18n.formatNumber(estimatedReach(this.minimumCents())));
  readonly rewardPlanName = computed(() => this.planText.name(REWARD_PLAN, 'Mensal'));
  readonly onFreePlan = computed(() => this.subscription()?.plan === 'FREE_TRIAL');
  readonly creditsOpen = signal(false);
  readonly creditPacks = computed(() => this.overview()?.credits?.packs ?? []);
  readonly creditChannels = computed(() => this.overview()?.credits?.channels ?? []);
  readonly reachPerBrl = computed(() => this.overview()?.credits?.reachPerBrl ?? 150);

  readonly campaignStatus = computed(() => this.campaign()?.status ?? 'DRAFT');
  readonly editableCampaign = computed(() => this.campaignStatus() === 'DRAFT' || this.campaignStatus() === 'REJECTED');
  readonly campaignMinimum = computed(() => this.campaign()?.minimumCents ?? FALLBACK_REWARD_CENTS);
  readonly budgetCeiling = computed(() => Math.max(this.campaignMinimum(), this.creditCents() + (this.campaign()?.heldCents ?? 0)));
  readonly budgetLabel = computed(() => this.i18n.formatCurrency(this.budgetCents()));
  readonly budgetReach = computed(() => this.i18n.formatNumber(estimatedReach(this.budgetCents())));
  readonly authorizationVersion = computed(() => this.campaign()?.authorizationRequired ?? 'v1');
  readonly authorized = computed(() => this.campaign()?.authorized ?? false);
  readonly authorizationStale = computed(() => {
    const campaign = this.campaign();
    return !!campaign && campaign.authorizedAt !== null && campaign.authorizationVersion !== campaign.authorizationRequired;
  });
  readonly authorizationText = computed(() => this.t(`campaign.authorization.${this.authorizationVersion()}.text`));
  readonly authorizationPlatforms = computed(() => this.t(`campaign.authorization.${this.authorizationVersion()}.platforms`));
  readonly acceptedLabel = computed(() => {
    const campaign = this.campaign();
    if (!campaign?.authorizedAt || !campaign.authorized) return '';
    return this.t('campaign.authorization.acceptedAt', {
      date: this.i18n.formatDate(campaign.authorizedAt, 'long'),
      version: campaign.authorizationVersion ?? '',
    });
  });

  readonly briefingReady = computed(() => {
    const placed = this.region().trim().length > 0 || (this.city().trim().length > 0 && this.radiusKm() !== null);
    const aged = this.ageMin() !== null && this.ageMax() !== null && (this.ageMin() ?? 0) <= (this.ageMax() ?? 0);
    const dated = this.startsAt().length > 0 && this.endsAt().length > 0 && this.endsAt() > this.startsAt();
    const written = this.adCopy().trim().length > 0 || this.aiCopyAllowed();
    return placed && this.language() !== null && aged && dated && written;
  });

  readonly canSubmit = computed(
    () =>
      this.editableCampaign() &&
      this.budgetCents() >= this.campaignMinimum() &&
      this.budgetCents() <= this.creditCents() &&
      this.selectedChannels().length > 0 &&
      this.briefingReady() &&
      this.authorized(),
  );

  readonly videos = computed<VideoOption[]>(() =>
    this.links()
      .filter((link) => link.trailer?.status === 'READY' && link.trailer.script)
      .map((link) => ({
        link,
        name: link.label?.trim() || this.platformText.name(link.platform),
        headline: link.trailer!.script!.headline,
        tile: {
          id: link.id,
          platform: link.platform,
          label: link.label,
          handle: link.handle,
          url: link.url,
          tileSize: 'W' as const,
          preview: link.preview,
          trailer: link.trailer!.script,
        },
      })),
  );

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const [overview, referral, campaign] = await Promise.all([
        this.billing.overview(),
        this.referrals.overview(),
        this.campaigns.current().catch(() => null),
      ]);
      this.overview.set(overview);
      this.referral.set(referral);
      if (campaign) this.applyCampaign(campaign);
    } catch (error) {
      this.loadError.set(this.errors.message(error, 'billing.error.load'));
    } finally {
      this.loading.set(false);
    }
  }

  openCredits(): void {
    this.creditsOpen.set(true);
  }

  async refreshCredit(): Promise<void> {
    this.referral.set(await this.referrals.overview().catch(() => this.referral()));
  }

  async copyReferral(): Promise<void> {
    const text = this.inviteUrl() ? this.shareText() : null;
    if (!text) return;
    try {
      await this.document.defaultView?.navigator.clipboard.writeText(text);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2200);
    } catch {
      return;
    }
  }

  async shareReferral(): Promise<void> {
    const url = this.inviteUrl();
    if (!url) return;
    try {
      await this.document.defaultView?.navigator.share?.({ title: 'LoopGate', text: this.shareText(), url });
    } catch {
      return;
    }
  }

  isChannelOn(key: AdChannel): boolean {
    return this.selectedChannels().includes(key);
  }

  toggleChannel(key: AdChannel): void {
    this.selectedChannels.update((list) => (list.includes(key) ? list.filter((item) => item !== key) : [...list, key]));
    this.persist();
  }

  toggleChannelPanel(key: AdChannel): void {
    this.openChannel.update((current) => (current === key ? null : key));
  }

  settingsFor(key: AdChannel): ChannelSettings {
    return this.channelSettings()[key] ?? defaultSettings();
  }

  updateSettings(key: AdChannel, settings: ChannelSettings): void {
    this.channelSettings.update((current) => ({ ...current, [key]: normalizeSettings(settings) }));
    this.persist();
  }

  pickVideo(id: string): void {
    this.videoLinkId.update((current) => (current === id ? null : id));
    this.persist();
  }

  ageLabel(age: number): string {
    return age === AGE_STEPS[AGE_STEPS.length - 1] ? this.t('campaign.brief.ageTop', { age }) : this.t('campaign.brief.ageOption', { age });
  }

  setCity(value: string): void {
    this.city.set(value.slice(0, 80));
    this.persist();
  }

  setRegion(value: string): void {
    this.region.set(value.slice(0, 80));
    this.persist();
  }

  setRadius(value: number | null): void {
    this.radiusKm.set(value);
    this.persist();
  }

  setLanguage(value: string | null): void {
    this.language.set(value);
    this.persist();
  }

  setAgeMin(value: number | null): void {
    this.ageMin.set(value);
    const max = this.ageMax();
    if (value !== null && max !== null && value > max) this.ageMax.set(value);
    this.persist();
  }

  setAgeMax(value: number | null): void {
    this.ageMax.set(value);
    const min = this.ageMin();
    if (value !== null && min !== null && value < min) this.ageMin.set(value);
    this.persist();
  }

  setAdCopy(value: string): void {
    this.adCopy.set(value.slice(0, AD_COPY_MAX));
    this.persist();
  }

  toggleAiCopy(): void {
    this.aiCopyAllowed.update((current) => !current);
    this.persist();
  }

  setStartsAt(value: string): void {
    this.startsAt.set(value);
    if (value && this.endsAt() && this.endsAt() <= value) this.endsAt.set('');
    this.persist();
  }

  setEndsAt(value: string): void {
    this.endsAt.set(value);
    this.persist();
  }

  async toggleAuthorization(): Promise<void> {
    const current = this.campaign();
    if (!current || this.authorizing() || !this.editableCampaign()) return;
    if (this.campaignTimer) {
      clearTimeout(this.campaignTimer);
      this.campaignTimer = null;
      await this.pushCampaign();
    }
    this.authorizing.set(true);
    this.campaignError.set(null);
    try {
      const saved = await this.campaigns.authorize({ accepted: !this.authorized(), version: current.authorizationRequired });
      this.applyCampaign(saved);
    } catch (error) {
      this.campaignError.set(this.errors.message(error, 'campaign.authorization.error'));
    } finally {
      this.authorizing.set(false);
    }
  }

  private persist(): void {
    if (this.campaignTimer) clearTimeout(this.campaignTimer);
    this.campaignTimer = setTimeout(() => void this.pushCampaign(), SAVE_DEBOUNCE_MS);
  }

  private async pushCampaign(): Promise<void> {
    const current = this.campaign();
    if (!current || !this.editableCampaign()) return;
    this.saving.set(true);
    this.campaignError.set(null);
    try {
      const saved = await this.campaigns.save({
        videoLinkId: this.videoLinkId(),
        budgetCents: this.budgetCents(),
        city: this.city().trim() || null,
        region: this.region().trim() || null,
        radiusKm: this.radiusKm(),
        language: this.language(),
        ageMin: this.ageMin(),
        ageMax: this.ageMax(),
        adCopy: this.adCopy().trim() || null,
        aiCopyAllowed: this.aiCopyAllowed(),
        startsAt: fromDateInput(this.startsAt()),
        endsAt: fromDateInput(this.endsAt()),
        channels: CHANNEL_KEYS.map((key) => channelFromSettings(key, this.settingsFor(key), this.isChannelOn(key))),
      });
      this.campaign.set(saved);
    } catch (error) {
      this.campaignError.set(this.errors.message(error, 'campaign.saveError'));
    } finally {
      this.saving.set(false);
    }
  }

  private applyCampaign(campaign: Campaign): void {
    this.campaign.set(campaign);
    this.budgetCents.set(campaign.budgetCents);
    this.videoLinkId.set(campaign.videoLinkId);
    this.city.set(campaign.city ?? '');
    this.region.set(campaign.region ?? '');
    this.radiusKm.set(campaign.radiusKm);
    this.language.set(campaign.language);
    this.ageMin.set(campaign.ageMin);
    this.ageMax.set(campaign.ageMax);
    this.adCopy.set(campaign.adCopy ?? '');
    this.aiCopyAllowed.set(campaign.aiCopyAllowed);
    this.startsAt.set(toDateInput(campaign.startsAt));
    this.endsAt.set(toDateInput(campaign.endsAt));
    this.selectedChannels.set(campaign.channels.filter((channel) => channel.active).map((channel) => channel.channel));
    const settings: Partial<Record<AdChannel, ChannelSettings>> = {};
    for (const channel of campaign.channels) settings[channel.channel] = settingsFromChannel(channel);
    this.channelSettings.set(settings);
  }

  setBudget(cents: number): void {
    this.budgetCents.set(Math.max(0, Math.round(cents)));
    this.persist();
  }

  async submitCampaign(): Promise<void> {
    if (this.submitting()) return;
    if (this.campaignTimer) clearTimeout(this.campaignTimer);
    this.submitting.set(true);
    this.campaignError.set(null);
    try {
      await this.pushCampaign();
      this.applyCampaign(await this.campaigns.submit());
      await this.refreshCredit();
    } catch (error) {
      this.campaignError.set(this.errors.message(error, 'campaign.submitError'));
    } finally {
      this.submitting.set(false);
    }
  }

  async withdrawCampaign(): Promise<void> {
    const current = this.campaign();
    if (!current || this.submitting()) return;
    this.submitting.set(true);
    this.campaignError.set(null);
    try {
      this.applyCampaign(await this.campaigns.withdraw(current.id));
      await this.refreshCredit();
    } catch (error) {
      this.campaignError.set(this.errors.message(error, 'campaign.submitError'));
    } finally {
      this.submitting.set(false);
    }
  }
}
