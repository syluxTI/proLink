import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiErrorService } from '../../core/api/api-errors';
import { BillingService } from '../../core/api/billing.service';
import type { BillingOverview } from '../../core/api/billing.types';
import { CampaignsService } from '../../core/api/campaigns.service';
import type { Campaign, CampaignReport, ChannelReport } from '../../core/api/campaigns.types';
import type { Link, PublicLink } from '../../core/api/api.types';
import { LinksService } from '../../core/api/links.service';
import { ReferralsService } from '../../core/api/referrals.service';
import type { ReferralOverview } from '../../core/api/referrals.types';
import type { AdChannel } from '../../core/ads/campaign';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocalizedRoutes } from '../../core/i18n/localized-routes';
import { PlatformTextService } from '../../core/platforms/platform-text';
import { MagneticDirective } from '../../shared/motion/magnetic.directive';
import { MiniScreen } from '../../shared/mini-screen/mini-screen';
import { Texture } from '../../shared/texture/texture';
import { ToastService } from '../../shared/toast/toast';
import { TopNav } from '../../shared/top-nav/top-nav';
import { CreditSheet } from '../dashboard/credit-sheet/credit-sheet';
import { ReferralCard } from './referral-card/referral-card';

interface VideoOption {
  link: Link;
  tile: PublicLink;
  name: string;
  headline: string;
}

const CHANNEL_NAMES: Record<AdChannel, string> = {
  GOOGLE_ADS: 'Google Ads',
  YOUTUBE: 'YouTube',
  INSTAGRAM: 'Instagram',
  FACEBOOK: 'Facebook',
};

const REPORTABLE: Campaign['status'][] = ['SCHEDULED', 'RUNNING', 'PAUSED', 'FINISHED'];

const EDITABLE: Campaign['status'][] = ['DRAFT', 'REJECTED'];

const FALLBACK_REWARD_CENTS = 2000;

@Component({
  selector: 'app-campaigns',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TopNav, Texture, MagneticDirective, MiniScreen, CreditSheet, ReferralCard],
  templateUrl: './campaigns.html',
  styleUrl: './campaigns.scss',
})
export class Campaigns {
  private readonly campaigns = inject(CampaignsService);
  private readonly errors = inject(ApiErrorService);
  private readonly toast = inject(ToastService);
  private readonly linksApi = inject(LinksService);
  private readonly referrals = inject(ReferralsService);
  private readonly billing = inject(BillingService);
  private readonly platformText = inject(PlatformTextService);
  private readonly document = inject(DOCUMENT);
  readonly urls = inject(LocalizedRoutes);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly history = signal<Campaign[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly report = signal<CampaignReport | null>(null);
  readonly loading = signal(true);
  readonly loadingReport = signal(false);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  readonly listed = computed(() => this.history().filter((campaign) => REPORTABLE.includes(campaign.status)));
  readonly empty = computed(() => !this.loading() && this.listed().length === 0);

  readonly selected = computed(() => {
    const id = this.selectedId();
    return id ? (this.history().find((campaign) => campaign.id === id) ?? null) : null;
  });

  readonly canPause = computed(() => this.selected()?.status === 'RUNNING');
  readonly canResume = computed(() => this.selected()?.status === 'PAUSED');

  readonly activeChannels = computed(() => this.report()?.channels.filter((channel) => channel.active) ?? []);

  readonly createOpen = signal(false);
  readonly createLoading = signal(false);
  readonly createError = signal<string | null>(null);
  readonly creditsOpen = signal(false);
  readonly copied = signal(false);
  readonly aiBusy = signal(false);
  readonly videoSaving = signal(false);
  readonly links = signal<Link[]>([]);
  readonly draft = signal<Campaign | null>(null);
  readonly videoLinkId = signal<string | null>(null);
  readonly referral = signal<ReferralOverview | null>(null);
  readonly overview = signal<BillingOverview | null>(null);
  private createLoaded = false;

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

  readonly creditCents = computed(() => this.referral()?.creditCents ?? 0);
  readonly creditLabel = computed(() => this.i18n.formatCurrency(this.creditCents()));
  readonly minimumCents = computed(() => this.draft()?.minimumCents ?? this.referral()?.rewardCents ?? FALLBACK_REWARD_CENTS);
  readonly minimumLabel = computed(() => this.i18n.formatCurrency(this.minimumCents()));
  readonly creditProgress = computed(() => Math.min(100, (this.creditCents() / Math.max(1, this.minimumCents())) * 100));
  readonly creditReady = computed(() => this.creditCents() >= this.minimumCents());
  readonly creditPacks = computed(() => this.overview()?.credits?.packs ?? []);
  readonly creditChannels = computed(() => this.overview()?.credits?.channels ?? []);
  readonly reachPerBrl = computed(() => this.overview()?.credits?.reachPerBrl ?? 150);
  readonly rewardLabel = computed(() => this.i18n.formatCurrency(this.referral()?.rewardCents ?? FALLBACK_REWARD_CENTS));
  readonly targetLabel = computed(() => this.i18n.formatCurrency(this.referral()?.targetPriceCents ?? 2700));

  readonly inviteUrl = computed(() => {
    const code = this.referral()?.code;
    return code ? this.urls.absolute('invite', code) : '';
  });
  readonly shareText = computed(() => this.t('account.referral.shareText', { url: this.inviteUrl() }));
  readonly canShare = computed(() => typeof this.document.defaultView?.navigator?.share === 'function');
  readonly referralHint = computed(() => this.t('account.referral.hint', { amount: this.rewardLabel(), price: this.targetLabel() }));

  readonly editableDraft = computed(() => {
    const draft = this.draft();
    return !!draft && EDITABLE.includes(draft.status);
  });

  constructor() {
    void this.load();
  }

  openCreate(): void {
    this.createOpen.set(true);
    void this.loadCreate();
  }

  closeCreate(): void {
    this.createOpen.set(false);
  }

  private async loadCreate(): Promise<void> {
    if (this.createLoaded || this.createLoading()) return;
    this.createLoading.set(true);
    this.createError.set(null);
    try {
      const [links, referral, overview, draft] = await Promise.all([
        this.linksApi.list(),
        this.referrals.overview(),
        this.billing.overview(),
        this.campaigns.current().catch(() => null),
      ]);
      this.links.set(links);
      this.referral.set(referral);
      this.overview.set(overview);
      if (draft) {
        this.draft.set(draft);
        this.videoLinkId.set(draft.videoLinkId);
      }
      this.createLoaded = true;
    } catch (error) {
      this.createError.set(this.errors.message(error, 'campaigns.create.loadError'));
    } finally {
      this.createLoading.set(false);
    }
  }

  async pickVideo(id: string): Promise<void> {
    if (this.videoSaving()) return;
    const next = this.videoLinkId() === id ? null : id;
    this.videoLinkId.set(next);
    const draft = this.draft();
    if (!draft || !this.editableDraft()) return;
    this.videoSaving.set(true);
    try {
      this.draft.set(
        await this.campaigns.save({
          videoLinkId: next,
          budgetCents: draft.budgetCents,
          city: draft.city,
          region: draft.region,
          radiusKm: draft.radiusKm,
          language: draft.language,
          ageMin: draft.ageMin,
          ageMax: draft.ageMax,
          adCopy: draft.adCopy,
          aiCopyAllowed: draft.aiCopyAllowed,
          startsAt: draft.startsAt,
          endsAt: draft.endsAt,
          channels: draft.channels,
        }),
      );
    } catch (error) {
      this.videoLinkId.set(draft.videoLinkId);
      this.toast.error(this.errors.message(error, 'campaign.saveError'));
    } finally {
      this.videoSaving.set(false);
    }
  }

  async startAiVideo(): Promise<void> {
    if (this.aiBusy()) return;
    const list = this.links();
    if (list.length === 0) {
      this.toast.show(this.t('dashboard.toast.addForAi'));
      return;
    }
    const target = list.find((link) => link.trailer?.status !== 'READY') ?? list[0]!;
    this.aiBusy.set(true);
    try {
      const updated = await this.linksApi.generateTrailer(target.id, target.trailer?.notes ?? undefined, 'hype');
      this.links.update((items) => items.map((item) => (item.id === updated.id ? updated : item)));
      this.toast.success(this.t('campaigns.create.aiStarted'));
    } catch (error) {
      this.toast.error(this.errors.message(error, 'campaigns.create.aiError'));
    } finally {
      this.aiBusy.set(false);
    }
  }

  openCredits(): void {
    this.creditsOpen.set(true);
  }

  async refreshCredit(): Promise<void> {
    this.referral.set(await this.referrals.overview().catch(() => this.referral()));
  }

  async copyReferral(): Promise<void> {
    if (!this.inviteUrl()) return;
    try {
      await this.document.defaultView?.navigator.clipboard.writeText(this.shareText());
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

  private async load(): Promise<void> {
    try {
      const history = await this.campaigns.history();
      this.history.set(history);
      const first = history.find((campaign) => REPORTABLE.includes(campaign.status));
      if (first) await this.open(first.id);
    } catch (error) {
      this.error.set(this.errors.message(error, 'campaigns.error.load'));
    } finally {
      this.loading.set(false);
    }
  }

  async open(id: string): Promise<void> {
    if (this.loadingReport()) return;
    this.selectedId.set(id);
    this.loadingReport.set(true);
    try {
      this.report.set(await this.campaigns.report(id));
    } catch (error) {
      this.report.set(null);
      this.toast.error(this.errors.message(error, 'campaigns.error.report'));
    } finally {
      this.loadingReport.set(false);
    }
  }

  async pause(): Promise<void> {
    await this.toggle('pause');
  }

  async resume(): Promise<void> {
    await this.toggle('resume');
  }

  private async toggle(action: 'pause' | 'resume'): Promise<void> {
    const id = this.selectedId();
    if (!id || this.busy()) return;
    this.busy.set(true);
    try {
      const updated = action === 'pause' ? await this.campaigns.pause(id) : await this.campaigns.resume(id);
      this.history.update((list) => list.map((campaign) => (campaign.id === id ? updated : campaign)));
      this.toast.success(this.t(action === 'pause' ? 'campaigns.toast.paused' : 'campaigns.toast.resumed'));
      await this.open(id);
    } catch (error) {
      this.toast.error(this.errors.message(error, 'campaigns.error.toggle'));
    } finally {
      this.busy.set(false);
    }
  }

  channelName(channel: AdChannel): string {
    return CHANNEL_NAMES[channel];
  }

  statusLabel(status: Campaign['status']): string {
    return this.t(`campaign.status.${status}`);
  }

  launchLabel(channel: ChannelReport): string {
    return this.t(`campaigns.launch.${channel.launchStatus}`);
  }

  number(value: number): string {
    return this.i18n.formatNumber(value);
  }

  percent(value: number): string {
    return `${this.i18n.formatNumber(Math.round(value * 1000) / 10)}%`;
  }

  period(report: CampaignReport): string {
    if (!report.startsAt || !report.endsAt) return this.t('campaigns.period.open');
    return this.t('campaigns.period.range', {
      from: this.date(report.startsAt),
      to: this.date(report.endsAt),
    });
  }

  date(value: string | null): string {
    if (!value) return '—';
    return new Date(value).toLocaleDateString(this.i18n.locale(), { day: '2-digit', month: 'short', year: 'numeric' });
  }

  dateTime(value: string | null): string {
    if (!value) return '—';
    return new Date(value).toLocaleString(this.i18n.locale(), {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
}
