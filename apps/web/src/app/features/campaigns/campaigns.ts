import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiErrorService } from '../../core/api/api-errors';
import { CampaignsService } from '../../core/api/campaigns.service';
import type { Campaign, CampaignReport, ChannelReport } from '../../core/api/campaigns.types';
import type { AdChannel } from '../../core/ads/campaign';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocalizedRoutes } from '../../core/i18n/localized-routes';
import { MagneticDirective } from '../../shared/motion/magnetic.directive';
import { Texture } from '../../shared/texture/texture';
import { ToastService } from '../../shared/toast/toast';
import { TopNav } from '../../shared/top-nav/top-nav';

const CHANNEL_NAMES: Record<AdChannel, string> = {
  GOOGLE_ADS: 'Google Ads',
  YOUTUBE: 'YouTube',
  INSTAGRAM: 'Instagram',
  FACEBOOK: 'Facebook',
};

const REPORTABLE: Campaign['status'][] = ['SCHEDULED', 'RUNNING', 'PAUSED', 'FINISHED'];

@Component({
  selector: 'app-campaigns',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TopNav, Texture, MagneticDirective],
  templateUrl: './campaigns.html',
  styleUrl: './campaigns.scss',
})
export class Campaigns {
  private readonly campaigns = inject(CampaignsService);
  private readonly errors = inject(ApiErrorService);
  private readonly toast = inject(ToastService);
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

  constructor() {
    void this.load();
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
