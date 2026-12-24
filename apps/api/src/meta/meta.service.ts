import { BadRequestException, ForbiddenException, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { MetaGraphClient, type GraphParams } from './meta.client.js';
import type { MetaReadiness } from './meta.config.js';
import type {
  CreateAdInput,
  CreateAdSetInput,
  CreateCampaignInput,
  CreateLinkCreativeInput,
  CreateVideoCreativeInput,
  GraphAdAccountResponse,
  GraphCreatedResponse,
  GraphEntityStatusResponse,
  GraphInsightAction,
  GraphInsightRow,
  GraphListResponse,
  GraphSuccessResponse,
  GraphVideoStatusResponse,
  MetaAccountReport,
  MetaBillingEvent,
  MetaCreatedObject,
  MetaEntityStatus,
  MetaEntityStatusReport,
  MetaInsightAction,
  MetaInsightsRange,
  MetaInsightsReport,
  MetaInsightsRow,
  MetaInsightsTotals,
  MetaObjective,
  MetaOptimizationGoal,
  MetaRateLimitUsage,
  MetaTargetingInput,
  MetaVideoStatus,
  UploadVideoInput,
} from './meta.types.js';
import { META_ACCOUNT_READ_FIELDS, META_ENTITY_READ_FIELDS } from './meta.types.js';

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
  'actions',
  'action_values',
];

const DEFAULT_CITY_RADIUS_KM = 15;
const RAW_INSIGHT_LIMIT = 500;
const MAX_INSIGHT_PAGES = 20;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const VIDEO_READY_PHASES = new Set(['ready', 'complete']);
const VIDEO_FAILED_PHASES = new Set(['error', 'upload_failed', 'expired']);

const ACCOUNT_STATUS_LABELS: Record<number, string> = {
  1: 'ACTIVE',
  2: 'DISABLED',
  3: 'UNSETTLED',
  7: 'PENDING_RISK_REVIEW',
  8: 'PENDING_SETTLEMENT',
  9: 'IN_GRACE_PERIOD',
  100: 'PENDING_CLOSURE',
  101: 'CLOSED',
  201: 'ANY_ACTIVE',
  202: 'ANY_CLOSED',
};

const DISABLE_REASON_LABELS: Record<number, string> = {
  0: 'NONE',
  1: 'ADS_INTEGRITY_POLICY',
  2: 'ADS_IP_REVIEW',
  3: 'RISK_PAYMENT',
  4: 'GRAY_ACCOUNT_SHUT_DOWN',
  5: 'ADS_AFC_REVIEW',
  6: 'BUSINESS_INTEGRITY_RAR',
  7: 'PERMANENT_CLOSE',
  8: 'UNUSED_RESELLER_ACCOUNT',
  9: 'UNUSED_ACCOUNT',
  10: 'UMBRELLA_AD_ACCOUNT',
  11: 'BUSINESS_MANAGER_INTEGRITY_POLICY',
  12: 'MISREPRESENTED_AD_ACCOUNT',
  13: 'AOAB_DESHARE_LEGAL_ENTITY',
  14: 'CTX_THREAD_REVIEW',
  15: 'COMPROMISED_AD_ACCOUNT',
};

const DELIVERING_STATUSES = new Set(['ACTIVE', 'PREAPPROVED']);
const BLOCKED_STATUSES = new Set(['DISAPPROVED', 'PENDING_BILLING_INFO', 'WITH_ISSUES', 'ADSET_PAUSED', 'CAMPAIGN_PAUSED']);

const GOAL_BILLING: Record<MetaOptimizationGoal, MetaBillingEvent[]> = {
  LINK_CLICKS: ['IMPRESSIONS', 'LINK_CLICKS'],
  LANDING_PAGE_VIEWS: ['IMPRESSIONS'],
  IMPRESSIONS: ['IMPRESSIONS'],
  REACH: ['IMPRESSIONS'],
  THRUPLAY: ['IMPRESSIONS', 'THRUPLAY'],
  POST_ENGAGEMENT: ['IMPRESSIONS', 'POST_ENGAGEMENT', 'PAGE_LIKES'],
  OFFSITE_CONVERSIONS: ['IMPRESSIONS'],
  LEAD_GENERATION: ['IMPRESSIONS'],
  VALUE: ['IMPRESSIONS'],
};

const OBJECTIVE_GOALS: Record<MetaObjective, MetaOptimizationGoal[]> = {
  OUTCOME_AWARENESS: ['REACH', 'IMPRESSIONS', 'THRUPLAY'],
  OUTCOME_TRAFFIC: ['LINK_CLICKS', 'LANDING_PAGE_VIEWS', 'IMPRESSIONS', 'REACH'],
  OUTCOME_ENGAGEMENT: ['POST_ENGAGEMENT', 'THRUPLAY', 'IMPRESSIONS', 'REACH', 'LANDING_PAGE_VIEWS', 'OFFSITE_CONVERSIONS'],
  OUTCOME_LEADS: ['LEAD_GENERATION', 'OFFSITE_CONVERSIONS', 'LINK_CLICKS', 'LANDING_PAGE_VIEWS'],
  OUTCOME_APP_PROMOTION: ['LINK_CLICKS', 'OFFSITE_CONVERSIONS', 'VALUE'],
  OUTCOME_SALES: ['OFFSITE_CONVERSIONS', 'VALUE', 'LINK_CLICKS', 'LANDING_PAGE_VIEWS'],
};

const BID_STRATEGIES_WITH_AMOUNT = new Set(['LOWEST_COST_WITH_BID_CAP', 'COST_CAP', 'LOWEST_COST_WITH_MIN_ROAS']);
const CONVERSION_GOALS = new Set<MetaOptimizationGoal>(['OFFSITE_CONVERSIONS', 'VALUE']);

function num(value: string | undefined): number {
  const parsed = Number.parseFloat(value ?? '0');
  return Number.isFinite(parsed) ? parsed : 0;
}

function cents(value: string | undefined): number {
  return Math.round(num(value) * 100);
}

function minorUnits(value: string | undefined): number | null {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function compact(params: GraphParams): GraphParams {
  return Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== null));
}

function sleep(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}

function actionsOf(raw: GraphInsightAction[] | undefined): MetaInsightAction[] {
  return (raw ?? [])
    .filter((item) => typeof item.action_type === 'string' && item.action_type.length > 0)
    .map((item) => ({
      actionType: item.action_type as string,
      value: num(item.value),
      oneDayView: item['1d_view'] === undefined ? null : num(item['1d_view']),
      sevenDayClick: item['7d_click'] === undefined ? null : num(item['7d_click']),
    }));
}

function mergeActions(groups: MetaInsightAction[][]): MetaInsightAction[] {
  const merged = new Map<string, MetaInsightAction>();
  for (const group of groups) {
    for (const action of group) {
      const current = merged.get(action.actionType);
      if (!current) {
        merged.set(action.actionType, { ...action });
        continue;
      }
      merged.set(action.actionType, {
        actionType: action.actionType,
        value: current.value + action.value,
        oneDayView: current.oneDayView === null && action.oneDayView === null ? null : (current.oneDayView ?? 0) + (action.oneDayView ?? 0),
        sevenDayClick:
          current.sevenDayClick === null && action.sevenDayClick === null ? null : (current.sevenDayClick ?? 0) + (action.sevenDayClick ?? 0),
      });
    }
  }
  return [...merged.values()];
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

  rateLimit(): MetaRateLimitUsage | null {
    return this.client.rateLimit;
  }

  async account(): Promise<MetaAccountReport> {
    const raw = await this.client.get<GraphAdAccountResponse>(this.client.adAccountId, {
      fields: META_ACCOUNT_READ_FIELDS.join(','),
    });
    return this.accountReport(raw);
  }

  async assertAccountUsable(): Promise<MetaAccountReport> {
    const report = await this.account();
    if (!report.usable) throw new ForbiddenException(report.blockedBy ?? 'A conta de anúncios não está apta a veicular.');
    return report;
  }

  async createCampaign(input: CreateCampaignInput): Promise<MetaCreatedObject> {
    if (input.dailyBudgetCents && input.lifetimeBudgetCents) {
      throw new BadRequestException('Escolha orçamento diário ou total na campanha, não os dois.');
    }
    const created = await this.client.post<GraphCreatedResponse>(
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
    if (input.dailyBudgetCents && input.lifetimeBudgetCents) {
      throw new BadRequestException('Escolha orçamento diário ou total no conjunto de anúncios, não os dois.');
    }
    if (!input.dailyBudgetCents && !input.lifetimeBudgetCents) {
      this.logger.debug(`Ad set ${input.name} created without its own budget, campaign budget optimization assumed`);
    }
    if (input.lifetimeBudgetCents && !input.endTime) {
      throw new BadRequestException('Orçamento total exige data de término no conjunto de anúncios.');
    }
    this.assertGoal(input);
    this.assertBid(input.bidStrategy, input.bidAmountCents);
    const promotedObject = compact({
      pixel_id: input.promotedPixelId,
      custom_event_type: input.promotedCustomEventType,
      page_id: input.promotedPageId,
    });
    if (CONVERSION_GOALS.has(input.optimizationGoal) && !promotedObject['pixel_id']) {
      throw new BadRequestException(
        `A meta de otimização ${input.optimizationGoal} exige promoted_object com pixel_id e custom_event_type (promotedPixelId/promotedCustomEventType).`,
      );
    }
    if (input.optimizationGoal === 'LEAD_GENERATION' && !promotedObject['page_id']) {
      throw new BadRequestException('A meta de otimização LEAD_GENERATION exige promoted_object com page_id (promotedPageId).');
    }
    const created = await this.client.post<GraphCreatedResponse>(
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

  async uploadVideo(input: UploadVideoInput): Promise<MetaCreatedObject & { title?: string }> {
    if (!input.filePath && !input.fileUrl && !input.buffer) {
      throw new BadRequestException('Informe filePath, buffer ou fileUrl para subir o vídeo.');
    }
    const path = this.client.accountPath('advideos');
    const params = compact({ name: input.name, title: input.name });
    if (input.fileUrl) {
      const byUrl = await this.client.post<GraphCreatedResponse>(
        path,
        { ...params, file_url: input.fileUrl },
        { video: true, timeoutMs: 120_000 },
      );
      this.logger.log(`Uploaded Meta ad video ${byUrl.id} from file_url`);
      return byUrl;
    }
    const uploaded = await this.client.upload<GraphCreatedResponse>(path, params, {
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
    const raw = await this.client.get<GraphVideoStatusResponse>(videoId, { fields: 'id,status' });
    const status = raw.status;
    const phase = status?.video_status ?? status?.processing_phase?.status ?? status?.uploading_phase?.status ?? null;
    const errors = [...(status?.errors ?? []), ...(status?.processing_phase?.errors ?? []), ...(status?.uploading_phase?.errors ?? [])]
      .map((item) => item.message ?? '')
      .filter(Boolean);
    return {
      id: raw.id ?? videoId,
      ready: phase !== null && VIDEO_READY_PHASES.has(phase),
      failed: (phase !== null && VIDEO_FAILED_PHASES.has(phase)) || errors.length > 0,
      phase,
      errors,
    };
  }

  async waitForVideo(videoId: string, options: { timeoutMs?: number; intervalMs?: number } = {}): Promise<MetaVideoStatus> {
    const intervalMs = options.intervalMs ?? 5_000;
    const deadline = Date.now() + (options.timeoutMs ?? 300_000);
    let last = await this.videoStatus(videoId);
    while (!last.ready && !last.failed && Date.now() < deadline) {
      await sleep(intervalMs);
      last = await this.videoStatus(videoId);
    }
    if (last.failed) {
      throw new BadRequestException(
        `A Meta rejeitou o vídeo ${videoId}${last.phase ? ` (${last.phase})` : ''}: ${last.errors.join('; ') || 'sem detalhes'}`,
      );
    }
    if (!last.ready) {
      throw new BadRequestException(
        `O vídeo ${videoId} ainda estava em ${last.phase ?? 'processing'} quando o tempo de processamento acabou; tente de novo mais tarde.`,
      );
    }
    return last;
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
    const created = await this.client.post<GraphCreatedResponse>(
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

  async entityStatus(objectId: string): Promise<MetaEntityStatusReport> {
    const raw = await this.client.get<GraphEntityStatusResponse>(objectId, { fields: META_ENTITY_READ_FIELDS.join(',') });
    const effectiveStatus = raw.effective_status ?? null;
    const issues = (raw.issues_info ?? []).map((issue) => ({
      code: issue.error_code === undefined ? null : String(issue.error_code),
      summary: issue.error_summary ?? null,
      message: issue.error_message ?? null,
      level: issue.level ?? null,
    }));
    return {
      id: raw.id ?? objectId,
      name: raw.name ?? null,
      status: raw.status ?? null,
      effectiveStatus,
      deliverable: effectiveStatus !== null && DELIVERING_STATUSES.has(effectiveStatus),
      blocked: (effectiveStatus !== null && BLOCKED_STATUSES.has(effectiveStatus)) || issues.length > 0,
      issues,
    };
  }

  pause(objectId: string): Promise<GraphSuccessResponse> {
    return this.setStatus(objectId, 'PAUSED');
  }

  resume(objectId: string): Promise<GraphSuccessResponse> {
    return this.setStatus(objectId, 'ACTIVE');
  }

  async campaignInsights(campaignId: string, range: MetaInsightsRange = {}): Promise<MetaInsightsReport> {
    const rows = await this.insights(campaignId, 'campaign', range);
    return { campaignId, rows, totals: this.sum(rows), empty: rows.length === 0 };
  }

  accountInsights(range: MetaInsightsRange = {}): Promise<MetaInsightsRow[]> {
    return this.insights(this.client.adAccountId, 'campaign', range);
  }

  private async insights(objectId: string, level: 'campaign' | 'adset' | 'ad' | 'account', range: MetaInsightsRange): Promise<MetaInsightsRow[]> {
    const { since, until, datePreset, timeIncrement } = range;
    if (since && !until) throw new BadRequestException('Informe since e until juntos ao puxar insights.');
    if (!since && until) throw new BadRequestException('Informe since e until juntos ao puxar insights.');
    if (since && !ISO_DATE.test(since)) throw new BadRequestException('A data inicial do período precisa estar em YYYY-MM-DD.');
    if (until && !ISO_DATE.test(until)) throw new BadRequestException('A data final do período precisa estar em YYYY-MM-DD.');
    if (since && until && since > until) throw new BadRequestException('A data inicial do período não pode ser maior que a final.');

    const maxPages = Math.max(1, Math.min(range.maxPages ?? MAX_INSIGHT_PAGES, MAX_INSIGHT_PAGES));
    const rows: MetaInsightsRow[] = [];
    let after: string | undefined;

    for (let page = 0; page < maxPages; page += 1) {
      const response = await this.client.get<GraphListResponse<GraphInsightRow>>(`${objectId}/insights`, {
        fields: INSIGHT_FIELDS.join(','),
        level,
        limit: RAW_INSIGHT_LIMIT,
        ...(since && until ? { time_range: { since, until } } : {}),
        ...(!since && !until ? { date_preset: datePreset ?? 'last_30d' } : {}),
        ...(timeIncrement ? { time_increment: timeIncrement } : {}),
        ...(after ? { after } : {}),
      });
      for (const raw of response.data ?? []) rows.push(this.row(raw));
      const next = response.paging?.cursors?.after;
      if (!response.paging?.next || !next || (response.data ?? []).length === 0) return rows;
      after = next;
    }
    this.logger.warn(`Insights de ${objectId} truncados em ${maxPages} páginas de ${RAW_INSIGHT_LIMIT} linhas`);
    return rows;
  }

  private row(raw: GraphInsightRow): MetaInsightsRow {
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
      actions: actionsOf(raw.actions),
      actionValues: actionsOf(raw.action_values),
    };
  }

  private sum(rows: MetaInsightsRow[]): MetaInsightsTotals {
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
      actions: mergeActions(rows.map((row) => row.actions)),
    };
  }

  private accountReport(raw: GraphAdAccountResponse): MetaAccountReport {
    const accountStatus = raw.account_status ?? null;
    const disableReason = raw.disable_reason ?? null;
    const hasFundingSource = Boolean(raw.funding_source_details?.id || raw.funding_source_details?.display_string);
    const statusLabel = accountStatus === null ? 'UNKNOWN' : (ACCOUNT_STATUS_LABELS[accountStatus] ?? `UNKNOWN_${accountStatus}`);
    const disableLabel = disableReason === null ? null : (DISABLE_REASON_LABELS[disableReason] ?? `UNKNOWN_${disableReason}`);
    const active = accountStatus === 1 || accountStatus === 9 || accountStatus === 201;
    const usable = active && hasFundingSource;
    const blockedBy = usable
      ? null
      : !active
        ? `A conta de anúncios ${raw.id ?? this.client.adAccountId} está em ${statusLabel}${disableLabel && disableLabel !== 'NONE' ? ` por ${disableLabel}` : ''}: nenhum anúncio vai veicular enquanto isso não for resolvido no Gerenciador de Anúncios.`
        : `A conta de anúncios ${raw.id ?? this.client.adAccountId} não tem forma de pagamento cadastrada: a Meta aceita criar campanha pausada mas recusa a veiculação.`;
    return {
      id: raw.id ?? this.client.adAccountId,
      accountId: raw.account_id ?? null,
      accountStatus,
      accountStatusLabel: statusLabel,
      disableReason,
      disableReasonLabel: disableLabel,
      currency: raw.currency ?? null,
      timezone: raw.timezone_name ?? null,
      spendCapCents: minorUnits(raw.spend_cap),
      amountSpentCents: minorUnits(raw.amount_spent),
      balanceCents: minorUnits(raw.balance),
      hasFundingSource,
      fundingSource: raw.funding_source_details?.display_string ?? null,
      businessId: raw.business?.id ?? null,
      usable,
      blockedBy,
    };
  }

  private assertGoal(input: CreateAdSetInput): void {
    const allowedBilling = GOAL_BILLING[input.optimizationGoal];
    if (allowedBilling && !allowedBilling.includes(input.billingEvent)) {
      throw new BadRequestException(
        `billing_event ${input.billingEvent} não combina com optimization_goal ${input.optimizationGoal}; a Meta aceita ${allowedBilling.join(', ')}.`,
      );
    }
    if (input.objective) {
      const allowedGoals = OBJECTIVE_GOALS[input.objective];
      if (allowedGoals && !allowedGoals.includes(input.optimizationGoal)) {
        throw new BadRequestException(
          `optimization_goal ${input.optimizationGoal} não combina com o objetivo ${input.objective}; a Meta aceita ${allowedGoals.join(', ')}.`,
        );
      }
    }
  }

  private assertBid(bidStrategy: string | undefined, bidAmountCents: number | undefined): void {
    if (bidAmountCents && (!bidStrategy || !BID_STRATEGIES_WITH_AMOUNT.has(bidStrategy))) {
      throw new BadRequestException('bid_amount só vale com bid_strategy LOWEST_COST_WITH_BID_CAP, COST_CAP ou LOWEST_COST_WITH_MIN_ROAS.');
    }
    if (bidStrategy && BID_STRATEGIES_WITH_AMOUNT.has(bidStrategy) && !bidAmountCents) {
      throw new BadRequestException(`bid_strategy ${bidStrategy} exige bid_amount em centavos da moeda da conta.`);
    }
  }

  private async setStatus(objectId: string, status: MetaEntityStatus): Promise<GraphSuccessResponse> {
    const result = await this.client.post<GraphSuccessResponse>(objectId, { status });
    this.logger.log(`Meta object ${objectId} moved to ${status}`);
    return result;
  }

  private async createCreative(name: string, objectStorySpec: GraphParams, urlTags?: string): Promise<MetaCreatedObject> {
    const created = await this.client.post<GraphCreatedResponse>(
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
    const explicit = (input.regionKeys?.length ?? 0) > 0 || (input.cityKeys?.length ?? 0) > 0 || (input.cityTargets?.length ?? 0) > 0;
    const countries = input.countries && input.countries.length > 0 ? input.countries : explicit ? undefined : this.client.defaultCountries;
    const cities =
      input.cityTargets && input.cityTargets.length > 0
        ? input.cityTargets.map((city) => ({ key: city.key, radius: city.radiusKm ?? DEFAULT_CITY_RADIUS_KM, distance_unit: 'kilometer' }))
        : input.cityKeys?.map((key) => ({ key, radius: DEFAULT_CITY_RADIUS_KM, distance_unit: 'kilometer' }));
    const geo = compact({
      countries,
      regions: input.regionKeys?.map((key) => ({ key })),
      cities,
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
