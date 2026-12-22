import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AdminCampaignsService } from '../../core/api/admin.service';
import type { ReviewCampaign } from '../../core/api/admin.types';
import { ApiErrorService } from '../../core/api/api-errors';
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

const REASON_MIN = 5;

@Component({
  selector: 'app-admin',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, TopNav, Texture, MagneticDirective],
  templateUrl: './admin.html',
  styleUrl: './admin.scss',
})
export class Admin {
  private readonly admin = inject(AdminCampaignsService);
  private readonly errors = inject(ApiErrorService);
  private readonly toast = inject(ToastService);
  readonly urls = inject(LocalizedRoutes);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly queue = signal<ReviewCampaign[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly busyId = signal<string | null>(null);
  readonly rejectingId = signal<string | null>(null);
  readonly reason = signal('');
  readonly reasonError = signal<string | null>(null);

  readonly total = computed(() => this.queue().length);

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      this.queue.set(await this.admin.queue());
      this.error.set(null);
    } catch (error) {
      this.error.set(this.errors.message(error, 'admin.error.load'));
    } finally {
      this.loading.set(false);
    }
  }

  channelName(channel: AdChannel): string {
    return CHANNEL_NAMES[channel];
  }

  activeChannels(campaign: ReviewCampaign): ReviewCampaign['channels'] {
    return campaign.channels.filter((channel) => channel.active);
  }

  advertiser(campaign: ReviewCampaign): string {
    const user = campaign.user;
    return user.displayName?.trim() || user.name?.trim() || user.email;
  }

  interestsLabel(interests: string[]): string {
    if (interests.length === 0) return this.t('ads.audience.broad');
    return interests.map((key) => this.t(`ads.interest.${key}`)).join(', ');
  }

  placeLabel(campaign: ReviewCampaign): string {
    const parts: string[] = [];
    if (campaign.city) {
      parts.push(campaign.radiusKm ? `${campaign.city} · ${this.t('campaign.brief.radiusOption', { count: campaign.radiusKm })}` : campaign.city);
    }
    if (campaign.region) parts.push(campaign.region);
    return parts.join(' · ') || '—';
  }

  languageLabel(campaign: ReviewCampaign): string {
    return campaign.language ? this.t(`ads.language.${campaign.language}`) : '—';
  }

  ageLabel(campaign: ReviewCampaign): string {
    if (campaign.ageMin === null || campaign.ageMax === null) return '—';
    return `${campaign.ageMin}–${campaign.ageMax}`;
  }

  periodLabel(campaign: ReviewCampaign): string {
    if (!campaign.startsAt || !campaign.endsAt) return '—';
    return `${this.i18n.formatDate(campaign.startsAt, 'medium')} → ${this.i18n.formatDate(campaign.endsAt, 'medium')}`;
  }

  authorizationLabel(campaign: ReviewCampaign): string {
    if (!campaign.authorizedAt) return '';
    return this.t('admin.card.authorization', {
      date: this.i18n.formatDateTime(campaign.authorizedAt),
      version: campaign.authorizationVersion ?? '',
    });
  }

  async approve(campaign: ReviewCampaign): Promise<void> {
    if (this.busyId()) return;
    this.busyId.set(campaign.id);
    try {
      await this.admin.approve(campaign.id);
      this.drop(campaign.id);
      this.toast.success(this.t('admin.toast.approved'));
    } catch (error) {
      this.toast.error(this.errors.message(error, 'admin.toast.approveError'));
      await this.load();
    } finally {
      this.busyId.set(null);
    }
  }

  openReject(campaign: ReviewCampaign): void {
    this.rejectingId.set(campaign.id);
    this.reason.set(campaign.reviewNote ?? '');
    this.reasonError.set(null);
  }

  cancelReject(): void {
    this.rejectingId.set(null);
    this.reason.set('');
    this.reasonError.set(null);
  }

  async confirmReject(campaign: ReviewCampaign): Promise<void> {
    if (this.busyId()) return;
    const reason = this.reason().trim();
    if (reason.length < REASON_MIN) {
      this.reasonError.set(this.t('admin.reject.tooShort'));
      return;
    }
    this.busyId.set(campaign.id);
    try {
      await this.admin.reject(campaign.id, reason);
      this.drop(campaign.id);
      this.cancelReject();
      this.toast.success(this.t('admin.toast.rejected'));
    } catch (error) {
      this.reasonError.set(this.errors.message(error, 'admin.toast.rejectError'));
    } finally {
      this.busyId.set(null);
    }
  }

  private drop(id: string): void {
    this.queue.update((list) => list.filter((item) => item.id !== id));
  }
}
