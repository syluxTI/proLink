import { BadRequestException, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { MetaGraphClient, type GraphParams } from './meta.client.js';
import type { MetaReadiness } from './meta.config.js';
import type {
  CreateAdInput,
  CreateAdSetInput,
  CreateCampaignInput,
  CreateLinkCreativeInput,
  CreateVideoCreativeInput,
  GraphListResponse,
  MetaCreatedObject,
  MetaEntityStatus,
  MetaInsightsRange,
  MetaInsightsReport,
  MetaInsightsRow,
  MetaTargetingInput,
  MetaVideoStatus,
  MetaVideoUploadResult,
  UploadVideoInput,
} from './meta.types.js';

const INSIGHT_FIELDS = [
  'campaign_id',
  'campaign_name',
  'impressions',
  'reach',
  'clicks',
  'unique_clicks',
  'spend',
  'cpc',
  'cpm',
  'ctr',
  'frequency',
  'account_currency',
  'date_start',
  'date_stop',
];

const RAW_INSIGHT_LIMIT = 500;

interface RawInsight {
  campaign_id?: string;
  campaign_name?: string;
  impressions?: string;
  reach?: string;
  clicks?: string;
  unique_clicks?: string;
  spend?: string;
  cpc?: string;
  cpm?: string;
  ctr?: string;
  frequency?: string;
  account_currency?: string;
  date_start?: string;
  date_stop?: string;
}

interface RawVideoStatus {
  id?: string;
  status?: { video_status?: string; processing_phase?: { status?: string }; uploading_phase?: { status?: string }; errors?: { message?: string }[] };
}

function num(value: string | undefined): number {
  const parsed = Number.parseFloat(value ?? '0');
  return Number.isFinite(parsed) ? parsed : 0;
}

function cents(value: string | undefined): number {
  return Math.round(num(value) * 100);
}

function compact(params: GraphParams): GraphParams {
  return Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== null));
}

@Injectable()
export class MetaService implements OnModuleInit {
  private readonly logger = new Logger(MetaService.name);

  constructor(private readonly client: MetaGraphClient) {}

  onModuleInit(): void {
    const readiness = this.client.readiness;
    if (readiness.ready) {
      this.logger.log(`Meta Marketing API ${readiness.graphVersion} ready for ${this.client.adAccountId}`);
      if (!readiness.appSecretProof) this.logger.warn('META_APP_SECRET missing: requests go out without appsecret_proof');
      return;
    }
    this.logger.warn(`Meta Marketing API disabled, missing ${readiness.missing.join(', ')}: ${readiness.blockedBy ?? ''}`);
  }

  status(): MetaReadiness {
    return this.client.readiness;
  }

  async createCampaign(input: CreateCampaignInput): Promise<MetaCreatedObject> {
    if (input.dailyBudgetCents && input.lifetimeBudgetCents) {
      throw new BadRequestException('Escolha orçamento diário ou total na campanha, não os dois.');
    }
    const created = await this.client.post<MetaCreatedObject>(
      this.client.accountPath('campaigns'),
      compact({
        name: input.name,
        objective: input.objective,
        status: input.status ?? 'PAUSED',
        special_ad_categories: input.specialAdCategories ?? [],
        buying_type: 'AUCTION',
        daily_budget: input.dailyBudgetCents,
        lifetime_budget: input.lifetimeBudgetCents,
        bid_strategy: input.dailyBudgetCents || input.lifetimeBudgetCents ? input.bidStrategy : undefined,
        spend_cap: input.spendCapCents,
        start_time: input.startTime,
        stop_time: input.stopTime,
      }),
    );
    this.logger.log(`Created Meta campaign ${created.id} (${input.objective})`);
    return created;
  }

  async createAdSet(input: CreateAdSetInput): Promise<MetaCreatedObject> {
    if (!input.dailyBudgetCents && !input.lifetimeBudgetCents) {
      this.logger.debug(`Ad set ${input.name} created without its own budget, campaign budget optimization assumed`);
    }
    if (input.lifetimeBudgetCents && !input.endTime) {
      throw new BadRequestException('Orçamento total exige data de término no conjunto de anúncios.');
    }
    const promotedObject = compact({
      pixel_id: input.promotedPixelId,
      custom_event_type: input.promotedCustomEventType,
      page_id: input.promotedPageId,
    });
    const created = await this.client.post<MetaCreatedObject>(
      this.client.accountPath('adsets'),
      compact({
        name: input.name,
        campaign_id: input.campaignId,
        status: input.status ?? 'PAUSED',
        optimization_goal: input.optimizationGoal,
        billing_event: input.billingEvent,
        bid_strategy: input.bidStrategy,
        bid_amount: input.bidAmountCents,
        daily_budget: input.dailyBudgetCents,
        lifetime_budget: input.lifetimeBudgetCents,
        start_time: input.startTime,
        end_time: input.endTime,
        destination_type: input.destinationType,
        targeting: this.targeting(input.targeting ?? {}),
        promoted_object: Object.keys(promotedObject).length > 0 ? promotedObject : undefined,
      }),
    );
    this.logger.log(`Created Meta ad set ${created.id} on campaign ${input.campaignId}`);
    return created;
  }

  async uploadVideo(input: UploadVideoInput): Promise<MetaVideoUploadResult> {
    if (!input.filePath && !input.fileUrl && !input.buffer) {
      throw new BadRequestException('Informe filePath, buffer ou fileUrl para subir o vídeo.');
    }
    const path = this.client.accountPath('advideos');
    const params = compact({ name: input.name, title: input.name });
    if (input.fileUrl) {
      return this.client.post<MetaVideoUploadResult>(path, { ...params, file_url: input.fileUrl }, { timeoutMs: 120_000 });
    }
    const uploaded = await this.client.upload<MetaVideoUploadResult>(path, params, {
      field: 'source',
      filePath: input.filePath,
      buffer: input.buffer,
      fileName: input.fileName,
      contentType: input.contentType ?? 'video/mp4',
    });
    this.logger.log(`Uploaded Meta ad video ${uploaded.id}`);
    return uploaded;
  }

  async videoStatus(videoId: string): Promise<MetaVideoStatus> {
    const raw = await this.client.get<RawVideoStatus>(videoId, { fields: 'id,status' });
    const status = raw.status;
    const phase = status?.video_status ?? status?.processing_phase?.status ?? status?.uploading_phase?.status ?? null;
    return {
      id: raw.id ?? videoId,
      ready: phase === 'ready' || phase === 'complete',
      phase,
      errors: (status?.errors ?? []).map((item) => item.message ?? '').filter(Boolean),
    };
  }

  createVideoCreative(input: CreateVideoCreativeInput): Promise<MetaCreatedObject> {
    const callToAction = input.callToAction && input.callToAction !== 'NO_BUTTON' ? { type: input.callToAction, value: { link: input.link } } : undefined;
    const videoData = compact({
      video_id: input.videoId,
      message: input.message,
      title: input.title,
      link_description: input.linkDescription,
      image_url: input.thumbnailUrl,
      image_hash: input.thumbnailHash,
      call_to_action: callToAction ?? { type: 'LEARN_MORE', value: { link: input.link } },
    });
    return this.createCreative(input.name, this.storySpec(input.pageId, input.instagramUserId, { video_data: videoData }), input.urlTags);
  }

  createLinkCreative(input: CreateLinkCreativeInput): Promise<MetaCreatedObject> {
    const callToAction = input.callToAction && input.callToAction !== 'NO_BUTTON' ? { type: input.callToAction, value: { link: input.link } } : undefined;
    const linkData = compact({
      link: input.link,
      message: input.message,
      name: input.headline,
      description: input.description,
      image_hash: input.imageHash,
      call_to_action: callToAction,
    });
    return this.createCreative(input.name, this.storySpec(input.pageId, input.instagramUserId, { link_data: linkData }), input.urlTags);
  }

  async createAd(input: CreateAdInput): Promise<MetaCreatedObject> {
    const created = await this.client.post<MetaCreatedObject>(
      this.client.accountPath('ads'),
      compact({
        name: input.name,
        adset_id: input.adSetId,
        creative: { creative_id: input.creativeId },
        status: input.status ?? 'PAUSED',
        tracking_specs: input.trackingPixelId ? [{ 'action.type': ['offsite_conversion'], fb_pixel: [input.trackingPixelId] }] : undefined,
      }),
    );
    this.logger.log(`Created Meta ad ${created.id} on ad set ${input.adSetId}`);
    return created;
  }

  pause(objectId: string): Promise<{ success?: boolean }> {
    return this.setStatus(objectId, 'PAUSED');
  }

  resume(objectId: string): Promise<{ success?: boolean }> {
    return this.setStatus(objectId, 'ACTIVE');
  }

  async campaignInsights(campaignId: string, range: MetaInsightsRange = {}): Promise<MetaInsightsReport> {
    const rows = await this.insights(campaignId, 'campaign', range);
    return { campaignId, rows, totals: this.sum(rows) };
  }

  accountInsights(range: MetaInsightsRange = {}): Promise<MetaInsightsRow[]> {
    return this.insights(this.client.adAccountId, 'campaign', range);
  }

  private async insights(objectId: string, level: 'campaign' | 'adset' | 'ad' | 'account', range: MetaInsightsRange): Promise<MetaInsightsRow[]> {
    const { since, until, datePreset, timeIncrement } = range;
    if (since && !until) throw new BadRequestException('Informe since e until juntos ao puxar insights.');
    if (!since && until) throw new BadRequestException('Informe since e until juntos ao puxar insights.');
    if (since && until && since > until) throw new BadRequestException('A data inicial do período não pode ser maior que a final.');
    const response = await this.client.get<GraphListResponse<RawInsight>>(`${objectId}/insights`, {
      fields: INSIGHT_FIELDS.join(','),
      level,
      limit: RAW_INSIGHT_LIMIT,
      ...(since && until ? { time_range: { since, until } } : {}),
      ...(!since && !until ? { date_preset: datePreset ?? 'last_30d' } : {}),
      ...(timeIncrement ? { time_increment: timeIncrement } : {}),
    });
    return (response.data ?? []).map((row) => this.row(row));
  }

  private row(raw: RawInsight): MetaInsightsRow {
    return {
      dateStart: raw.date_start ?? null,
      dateStop: raw.date_stop ?? null,
      campaignId: raw.campaign_id ?? null,
      campaignName: raw.campaign_name ?? null,
      impressions: Math.round(num(raw.impressions)),
      reach: Math.round(num(raw.reach)),
      clicks: Math.round(num(raw.clicks)),
      uniqueClicks: Math.round(num(raw.unique_clicks)),
      spendCents: cents(raw.spend),
      cpcCents: cents(raw.cpc),
      cpmCents: cents(raw.cpm),
      ctr: num(raw.ctr),
      frequency: num(raw.frequency),
      currency: raw.account_currency ?? null,
    };
  }

  private sum(rows: MetaInsightsRow[]): MetaInsightsReport['totals'] {
    const totals = rows.reduce(
      (acc, row) => ({
        impressions: acc.impressions + row.impressions,
        reach: acc.reach + row.reach,
        clicks: acc.clicks + row.clicks,
        uniqueClicks: acc.uniqueClicks + row.uniqueClicks,
        spendCents: acc.spendCents + row.spendCents,
        currency: acc.currency ?? row.currency,
      }),
      { impressions: 0, reach: 0, clicks: 0, uniqueClicks: 0, spendCents: 0, currency: null as string | null },
    );
    return {
      ...totals,
      cpcCents: totals.clicks > 0 ? Math.round(totals.spendCents / totals.clicks) : 0,
      cpmCents: totals.impressions > 0 ? Math.round((totals.spendCents / totals.impressions) * 1000) : 0,
      ctr: totals.impressions > 0 ? (totals.clicks / totals.impressions) * 100 : 0,
      frequency: totals.reach > 0 ? totals.impressions / totals.reach : 0,
    };
  }

  private async setStatus(objectId: string, status: MetaEntityStatus): Promise<{ success?: boolean }> {
    const result = await this.client.post<{ success?: boolean }>(objectId, { status });
    this.logger.log(`Meta object ${objectId} moved to ${status}`);
    return result;
  }

  private async createCreative(name: string, objectStorySpec: GraphParams, urlTags?: string): Promise<MetaCreatedObject> {
    const created = await this.client.post<MetaCreatedObject>(
      this.client.accountPath('adcreatives'),
      compact({
        name,
        object_story_spec: objectStorySpec,
        url_tags: urlTags,
        degrees_of_freedom_spec: { creative_features_spec: { standard_enhancements: { enroll_status: 'OPT_OUT' } } },
      }),
    );
    this.logger.log(`Created Meta ad creative ${created.id}`);
    return created;
  }

  private storySpec(pageId: string | undefined, instagramUserId: string | undefined, data: GraphParams): GraphParams {
    const instagram = instagramUserId ?? this.client.instagramUserId;
    return compact({
      page_id: pageId ?? this.client.pageId,
      instagram_user_id: instagram,
      ...data,
    });
  }

  private targeting(input: MetaTargetingInput): GraphParams {
    const countries = input.countries && input.countries.length > 0 ? input.countries : this.client.defaultCountries;
    const geo = compact({
      countries,
      regions: input.regionKeys?.map((key) => ({ key })),
      cities: input.cityKeys?.map((key) => ({ key, radius: 15, distance_unit: 'kilometer' })),
    });
    const interests = input.interestIds?.map((id) => ({ id }));
    return compact({
      geo_locations: geo,
      age_min: input.ageMin,
      age_max: input.ageMax,
      genders: input.genders && input.genders.length > 0 ? input.genders : undefined,
      locales: input.localeIds && input.localeIds.length > 0 ? input.localeIds : undefined,
      flexible_spec: interests && interests.length > 0 ? [{ interests }] : undefined,
      exclusions: input.excludedInterestIds && input.excludedInterestIds.length > 0 ? { interests: input.excludedInterestIds.map((id) => ({ id })) } : undefined,
      publisher_platforms: input.publisherPlatforms && input.publisherPlatforms.length > 0 ? input.publisherPlatforms : undefined,
      facebook_positions: input.facebookPositions && input.facebookPositions.length > 0 ? input.facebookPositions : undefined,
      instagram_positions: input.instagramPositions && input.instagramPositions.length > 0 ? input.instagramPositions : undefined,
      device_platforms: input.devicePlatforms && input.devicePlatforms.length > 0 ? input.devicePlatforms : undefined,
      targeting_automation: { advantage_audience: 0 },
    });
  }
}
