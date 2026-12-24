import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { GoogleAdsClient } from './google-ads.client.js';
import { ADS_DATE, type AdsCampaignMetricsDto, type CreateAdsCampaignDto } from './dto/ads.dto.js';
import {
  type AccessibleCustomer,
  type AdsAccountSummary,
  type AdsBiddingStrategy,
  type AdsCampaignMetrics,
  type AdsCampaignSummary,
  type AdsChannelType,
  type AdsIntegrationStatus,
  type AdsMetricsGranularity,
  type AdsMetricsReport,
  type AdsMetricsTotals,
  type CampaignBudgetOperation,
  type CampaignCreate,
  type CampaignNetworkSettings,
  type CampaignOperation,
  type CampaignRow,
  type CreatedAdsCampaign,
  type CustomerRow,
  type GoogleAdsCampaignStatus,
} from './google-ads.types.js';

const CAMPAIGN_ID = /^\d{1,19}$/;
const MICROS_PER_UNIT = 1_000_000;
const MICROS_PER_CENT = MICROS_PER_UNIT / 100;
const REACH_WINDOW_DAYS = 92;
const NETWORK_CHANNELS: AdsChannelType[] = ['SEARCH', 'DISPLAY'];

const CAMPAIGN_FIELDS = [
  'campaign.id',
  'campaign.name',
  'campaign.status',
  'campaign.advertising_channel_type',
  'campaign.start_date',
  'campaign.end_date',
  'campaign.campaign_budget',
  'campaign_budget.name',
  'campaign_budget.amount_micros',
].join(', ');

const CUSTOMER_FIELDS = [
  'customer.id',
  'customer.descriptive_name',
  'customer.currency_code',
  'customer.time_zone',
  'customer.manager',
  'customer.test_account',
  'customer.status',
  'customer.auto_tagging_enabled',
].join(', ');

const CORE_METRICS = ['metrics.impressions', 'metrics.clicks', 'metrics.cost_micros', 'metrics.ctr', 'metrics.average_cpc'].join(', ');

const REACH_METRICS = ['metrics.unique_users', 'metrics.average_impression_frequency_per_user'].join(', ');

export function toInt64(value: string | number | undefined | null): number {
  if (value === undefined || value === null) return 0;
  const parsed = typeof value === 'number' ? value : Number(value.trim());
  if (!Number.isFinite(parsed)) return 0;
  return Math.round(parsed);
}

export function toFloat(value: string | number | undefined | null): number {
  if (value === undefined || value === null) return 0;
  const parsed = typeof value === 'number' ? value : Number(value.trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

export function centsToMicros(cents: number): number {
  return Math.round(cents) * MICROS_PER_CENT;
}

export function microsToCents(micros: number): number {
  return Math.round(micros / MICROS_PER_CENT);
}

function biddingStrategyOf(strategy: AdsBiddingStrategy): Pick<CampaignCreate, 'manualCpc' | 'targetSpend' | 'maximizeConversions'> {
  switch (strategy) {
    case 'MAXIMIZE_CLICKS':
      return { targetSpend: {} };
    case 'MAXIMIZE_CONVERSIONS':
      return { maximizeConversions: {} };
    default:
      return { manualCpc: {} };
  }
}

function networkSettingsOf(channelType: AdsChannelType, dto: CreateAdsCampaignDto): CampaignNetworkSettings {
  return {
    targetGoogleSearch: channelType === 'SEARCH',
    targetSearchNetwork: channelType === 'SEARCH' ? (dto.targetSearchNetwork ?? false) : false,
    targetContentNetwork: channelType === 'DISPLAY' ? true : (dto.targetContentNetwork ?? false),
    targetPartnerSearchNetwork: false,
  };
}

function idFromResourceName(resourceName: string): string {
  const parts = resourceName.split('/');
  return parts[parts.length - 1] ?? '';
}

function daysBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

@Injectable()
export class AdsService {
  private readonly logger = new Logger(AdsService.name);

  constructor(private readonly client: GoogleAdsClient) {}

  status(): AdsIntegrationStatus {
    return {
      apiVersion: this.client.apiVersion,
      credentialsConfigured: this.client.credentialsConfigured,
      operationalAccountConfigured: this.client.operationalAccountConfigured,
      loginCustomerId: this.client.loginCustomerId,
    };
  }

  async listAccessibleCustomers(): Promise<AccessibleCustomer[]> {
    const resourceNames = await this.client.listAccessibleCustomerResourceNames();
    return resourceNames.map((resourceName) => ({ resourceName, customerId: idFromResourceName(resourceName) }));
  }

  async account(customerId?: string): Promise<AdsAccountSummary> {
    const id = this.client.resolveCustomerId(customerId);
    const query = `SELECT ${CUSTOMER_FIELDS} FROM customer LIMIT 1`;
    const rows = await this.client.search<CustomerRow>(id, query, { maxPages: 1 });
    const customer = rows[0]?.customer;
    if (!customer) throw new NotFoundException(`Conta ${id} não retornou dados no Google Ads.`);
    return {
      customerId: customer.id ?? id,
      resourceName: customer.resourceName ?? `customers/${id}`,
      descriptiveName: customer.descriptiveName ?? null,
      currencyCode: customer.currencyCode ?? null,
      timeZone: customer.timeZone ?? null,
      manager: customer.manager ?? false,
      testAccount: customer.testAccount ?? false,
      status: customer.status ?? null,
      autoTaggingEnabled: customer.autoTaggingEnabled ?? false,
    };
  }

  async campaigns(customerId?: string): Promise<AdsCampaignSummary[]> {
    const id = this.client.resolveCustomerId(customerId);
    const query = `SELECT ${CAMPAIGN_FIELDS} FROM campaign WHERE campaign.status != 'REMOVED' ORDER BY campaign.id DESC`;
    const rows = await this.client.search<CampaignRow>(id, query);
    return rows.map((row) => this.campaignSummary(id, row));
  }

  async campaign(campaignId: string, customerId?: string): Promise<AdsCampaignSummary> {
    const id = this.client.resolveCustomerId(customerId);
    const target = this.campaignIdOf(campaignId);
    const query = `SELECT ${CAMPAIGN_FIELDS} FROM campaign WHERE campaign.id = ${target} LIMIT 1`;
    const rows = await this.client.search<CampaignRow>(id, query, { maxPages: 1 });
    const row = rows[0];
    if (!row?.campaign) throw new NotFoundException(`Campanha ${target} não existe na conta ${id}.`);
    return this.campaignSummary(id, row);
  }

  async createCampaign(dto: CreateAdsCampaignDto): Promise<CreatedAdsCampaign> {
    const id = this.client.resolveCustomerId(dto.customerId);
    const startDate = dto.startDate ? this.dateOf(dto.startDate, 'startDate') : null;
    const endDate = dto.endDate ? this.dateOf(dto.endDate, 'endDate') : null;
    if (startDate && endDate && endDate < startDate) {
      throw new BadRequestException('endDate não pode ser anterior a startDate.');
    }
    const channelType: AdsChannelType = dto.advertisingChannelType ?? 'SEARCH';
    const strategy: AdsBiddingStrategy = dto.biddingStrategy ?? 'MANUAL_CPC';
    const amountMicros = centsToMicros(dto.dailyBudgetCents);
    const status: GoogleAdsCampaignStatus = dto.startPaused === false ? 'ENABLED' : 'PAUSED';

    const budgetOperations: CampaignBudgetOperation[] = [
      {
        create: {
          name: `${dto.name} — orçamento ${Date.now()}`.slice(0, 255),
          amountMicros: String(amountMicros),
          deliveryMethod: 'STANDARD',
          explicitlyShared: false,
        },
      },
    ];
    const budgetResponse = await this.client.mutateCampaignBudgets(id, budgetOperations);
    const budgetResourceName = budgetResponse.results?.[0]?.resourceName;
    if (!budgetResourceName) {
      throw new BadRequestException('O Google Ads não devolveu o resource name do orçamento criado.');
    }

    const create: CampaignCreate = {
      name: dto.name,
      campaignBudget: budgetResourceName,
      advertisingChannelType: channelType,
      status,
      containsEuPoliticalAdvertising: 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING',
      ...biddingStrategyOf(strategy),
      ...(NETWORK_CHANNELS.includes(channelType) ? { networkSettings: networkSettingsOf(channelType, dto) } : {}),
      ...(startDate ? { startDate } : {}),
      ...(endDate ? { endDate } : {}),
    };

    const operations: CampaignOperation[] = [{ create }];
    let campaignResourceName: string | undefined;
    try {
      const campaignResponse = await this.client.mutateCampaigns(id, operations);
      campaignResourceName = campaignResponse.results?.[0]?.resourceName;
    } catch (error) {
      await this.discardBudget(id, budgetResourceName);
      throw error;
    }
    if (!campaignResourceName) {
      await this.discardBudget(id, budgetResourceName);
      throw new BadRequestException('O Google Ads não devolveu o resource name da campanha criada.');
    }

    this.logger.log(`Campaign ${campaignResourceName} created on ${id} with ${amountMicros} micros per day`);
    return {
      customerId: id,
      campaignId: idFromResourceName(campaignResourceName),
      campaignResourceName,
      budgetResourceName,
      name: dto.name,
      status,
      advertisingChannelType: channelType,
      biddingStrategy: strategy,
      startDate,
      endDate,
      dailyBudgetMicros: amountMicros,
      dailyBudgetCents: dto.dailyBudgetCents,
    };
  }

  pauseCampaign(campaignId: string, customerId?: string): Promise<AdsCampaignSummary> {
    return this.setCampaignStatus(campaignId, 'PAUSED', customerId);
  }

  resumeCampaign(campaignId: string, customerId?: string): Promise<AdsCampaignSummary> {
    return this.setCampaignStatus(campaignId, 'ENABLED', customerId);
  }

  async metrics(dto: AdsCampaignMetricsDto): Promise<AdsMetricsReport> {
    const id = this.client.resolveCustomerId(dto.customerId);
    const startDate = this.dateOf(dto.startDate, 'startDate');
    const endDate = this.dateOf(dto.endDate, 'endDate');
    if (endDate < startDate) throw new BadRequestException('endDate não pode ser anterior a startDate.');
    const granularity: AdsMetricsGranularity = dto.granularity ?? 'TOTAL';
    const campaignId = dto.campaignId ? this.campaignIdOf(dto.campaignId) : null;

    const filters = [`segments.date BETWEEN '${startDate}' AND '${endDate}'`];
    if (campaignId) filters.push(`campaign.id = ${campaignId}`);
    const where = `WHERE ${filters.join(' AND ')}`;
    const dateSegment = granularity === 'DAILY' ? ', segments.date' : '';

    const coreQuery = `SELECT campaign.id, campaign.name, campaign.status${dateSegment}, ${CORE_METRICS} FROM campaign ${where}`;
    const coreRows = await this.client.searchStream<CampaignRow>(id, coreQuery);

    const reach = await this.reachByKey(id, where, dateSegment, granularity, this.withinReachWindow(endDate));
    const rows: AdsCampaignMetrics[] = coreRows.map((row) => {
      const key = this.metricsKey(row.campaign?.id ?? '', row.segments?.date ?? null);
      const found = reach.values.get(key);
      const costMicros = toInt64(row.metrics?.costMicros);
      return {
        campaignId: row.campaign?.id ?? '',
        campaignName: row.campaign?.name ?? null,
        status: row.campaign?.status ?? null,
        date: row.segments?.date ?? null,
        impressions: toInt64(row.metrics?.impressions),
        clicks: toInt64(row.metrics?.clicks),
        costMicros,
        costCents: microsToCents(costMicros),
        ctr: toFloat(row.metrics?.ctr),
        averageCpcMicros: toInt64(row.metrics?.averageCpc),
        reach: found?.reach ?? null,
        averageFrequency: found?.frequency ?? null,
      };
    });

    const totals = rows.reduce<AdsMetricsTotals>(
      (acc, row) => ({
        impressions: acc.impressions + row.impressions,
        clicks: acc.clicks + row.clicks,
        costMicros: acc.costMicros + row.costMicros,
        costCents: acc.costCents + row.costCents,
        reach: row.reach === null ? acc.reach : (acc.reach ?? 0) + row.reach,
      }),
      { impressions: 0, clicks: 0, costMicros: 0, costCents: 0, reach: null },
    );

    return { customerId: id, startDate, endDate, granularity, reachAvailable: reach.available, totals, rows };
  }

  private async discardBudget(customerId: string, budgetResourceName: string): Promise<void> {
    try {
      await this.client.mutateCampaignBudgets(customerId, [{ remove: budgetResourceName }]);
      this.logger.warn(`Budget ${budgetResourceName} removed after the campaign creation failed`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Budget ${budgetResourceName} was created but could not be removed: ${message}`);
    }
  }

  private async setCampaignStatus(campaignId: string, status: GoogleAdsCampaignStatus, customerId?: string): Promise<AdsCampaignSummary> {
    const id = this.client.resolveCustomerId(customerId);
    const target = this.campaignIdOf(campaignId);
    const operations: CampaignOperation[] = [
      {
        update: { resourceName: `customers/${id}/campaigns/${target}`, status },
        updateMask: 'status',
      },
    ];
    await this.client.mutateCampaigns(id, operations);
    this.logger.log(`Campaign ${target} on ${id} moved to ${status}`);
    return this.campaign(target, id);
  }

  private async reachByKey(
    customerId: string,
    where: string,
    dateSegment: string,
    granularity: AdsMetricsGranularity,
    withinWindow: boolean,
  ): Promise<{ available: boolean; values: Map<string, { reach: number; frequency: number }> }> {
    const values = new Map<string, { reach: number; frequency: number }>();
    if (!withinWindow) {
      this.logger.warn(`Reach metrics skipped for ${customerId}: period is older than ${REACH_WINDOW_DAYS} days`);
      return { available: false, values };
    }
    const query = `SELECT campaign.id${dateSegment}, ${REACH_METRICS} FROM campaign ${where}`;
    try {
      const rows = await this.client.searchStream<CampaignRow>(customerId, query);
      for (const row of rows) {
        const key = this.metricsKey(row.campaign?.id ?? '', granularity === 'DAILY' ? (row.segments?.date ?? null) : null);
        values.set(key, {
          reach: toInt64(row.metrics?.uniqueUsers),
          frequency: toFloat(row.metrics?.averageImpressionFrequencyPerUser),
        });
      }
      return { available: true, values };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Reach metrics unavailable for ${customerId}: ${message}`);
      return { available: false, values };
    }
  }

  private metricsKey(campaignId: string, date: string | null): string {
    return `${campaignId}@${date ?? 'total'}`;
  }

  private campaignSummary(customerId: string, row: CampaignRow): AdsCampaignSummary {
    const amountMicros = row.campaignBudget?.amountMicros === undefined ? null : toInt64(row.campaignBudget.amountMicros);
    return {
      customerId,
      campaignId: row.campaign?.id ?? '',
      resourceName: row.campaign?.resourceName ?? `customers/${customerId}/campaigns/${row.campaign?.id ?? ''}`,
      name: row.campaign?.name ?? null,
      status: row.campaign?.status ?? null,
      advertisingChannelType: row.campaign?.advertisingChannelType ?? null,
      startDate: row.campaign?.startDate ?? null,
      endDate: row.campaign?.endDate ?? null,
      budgetResourceName: row.campaign?.campaignBudget ?? null,
      budgetName: row.campaignBudget?.name ?? null,
      dailyBudgetMicros: amountMicros,
      dailyBudgetCents: amountMicros === null ? null : microsToCents(amountMicros),
    };
  }

  private campaignIdOf(value: string): string {
    const normalized = value.trim().includes('/') ? idFromResourceName(value.trim()) : value.trim();
    if (!CAMPAIGN_ID.test(normalized)) throw new BadRequestException('campaignId precisa ser numérico.');
    return normalized;
  }

  private dateOf(value: string, field: string): string {
    const trimmed = value?.trim() ?? '';
    if (!ADS_DATE.test(trimmed) || Number.isNaN(Date.parse(trimmed))) {
      throw new BadRequestException(`${field} precisa estar no formato YYYY-MM-DD.`);
    }
    return trimmed;
  }

  private withinReachWindow(endDate: string): boolean {
    return daysBetween(new Date(endDate), new Date()) <= REACH_WINDOW_DAYS;
  }
}
