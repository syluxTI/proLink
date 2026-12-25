import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { GoogleAdsClient } from './google-ads.client.js';
import {
  ADS_DATE,
  type AdsCampaignMetricsDto,
  type CreateAdsCampaignDto,
  type CreatePerformanceMaxCampaignDto,
  type PerformanceMaxImagesDto,
  type UploadImageAssetDto,
} from './dto/ads.dto.js';
import {
  PMAX_IMAGE_LIMITS,
  PMAX_TEXT_LIMITS,
  type AccessibleCustomer,
  type AdsAccountSummary,
  type AdsAssetGroupSignals,
  type AdsBiddingStrategy,
  type AdsCampaignConversionGoal,
  type AdsCampaignMetrics,
  type AdsCampaignSummary,
  type AdsChannelType,
  type AdsConversionAction,
  type AdsIntegrationStatus,
  type AdsMetricsGranularity,
  type AdsMetricsReport,
  type AdsMetricsTotals,
  type AdsPmaxBiddingStrategy,
  type AssetGroupAssetOperation,
  type AssetGroupOperation,
  type AssetGroupSignalOperation,
  type AssetOperation,
  type CampaignBudgetOperation,
  type CampaignConversionGoalOperation,
  type CampaignCreate,
  type CampaignNetworkSettings,
  type CampaignOperation,
  type CampaignRow,
  type ConversionActionRow,
  type CreatedAdsCampaign,
  type CreatedPerformanceMaxCampaign,
  type CustomerRow,
  type GoogleAdsAssetFieldType,
  type GoogleAdsCampaignStatus,
  type GoogleAdsConversionActionCategory,
  type GoogleAdsConversionOrigin,
  type GoogleAdsMutateResponse,
  type PmaxImageAssetResourceNames,
  type PmaxTextAssetResourceNames,
  type UploadedImageAsset,
} from './google-ads.types.js';

const CAMPAIGN_ID = /^\d{1,19}$/;
const ASSET_ID = /^\d{1,19}$/;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const DATA_URL = /^data:[^;,]*;base64,/;
const MICROS_PER_UNIT = 1_000_000;
const MICROS_PER_CENT = MICROS_PER_UNIT / 100;
const REACH_WINDOW_DAYS = 92;
const NETWORK_CHANNELS: AdsChannelType[] = ['SEARCH', 'DISPLAY'];
const SEARCH_THEME_MAX_LENGTH = 80;
const SEARCH_THEMES_MAX = 25;

const CONVERSION_ACTION_FIELDS = ['conversion_action.id', 'conversion_action.name', 'conversion_action.status', 'conversion_action.type'].join(', ');

const CONVERSION_GOAL_FIELDS = ['conversion_action.id', 'conversion_action.category', 'conversion_action.origin'].join(', ');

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

function pmaxBiddingStrategyOf(strategy: AdsPmaxBiddingStrategy): Pick<CampaignCreate, 'maximizeConversions' | 'maximizeConversionValue'> {
  return strategy === 'MAXIMIZE_CONVERSION_VALUE' ? { maximizeConversionValue: {} } : { maximizeConversions: {} };
}

interface PerformanceMaxTexts {
  headlines: string[];
  longHeadlines: string[];
  descriptions: string[];
  businessName: string;
}

interface PerformanceMaxCreated {
  budgetResourceName: string;
  campaignResourceName?: string;
  assetGroupResourceName?: string;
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

  async createPerformanceMaxCampaign(dto: CreatePerformanceMaxCampaignDto): Promise<CreatedPerformanceMaxCampaign> {
    const id = this.client.resolveCustomerId(dto.customerId);
    const startDate = dto.startDate ? this.dateOf(dto.startDate, 'startDate') : null;
    const endDate = dto.endDate ? this.dateOf(dto.endDate, 'endDate') : null;
    if (startDate && endDate && endDate < startDate) {
      throw new BadRequestException('endDate não pode ser anterior a startDate.');
    }
    const name = dto.name?.trim() ?? '';
    if (!name) throw new BadRequestException('name é obrigatório na campanha Performance Max.');
    const finalUrl = this.finalUrlOf(dto.finalUrl);
    const texts = this.performanceMaxTexts(dto);
    const images = this.performanceMaxImages(id, dto.images);
    const searchThemes = this.searchThemesOf(dto.searchThemes ?? []);
    const conversionActionId = dto.conversionActionId ? this.numericIdOf(dto.conversionActionId, 'conversionActionId') : null;
    const strategy: AdsPmaxBiddingStrategy = dto.biddingStrategy ?? 'MAXIMIZE_CONVERSIONS';
    const amountMicros = centsToMicros(dto.dailyBudgetCents);
    const campaignStatus: GoogleAdsCampaignStatus = dto.startPaused === false ? 'ENABLED' : 'PAUSED';

    const budgetOperations: CampaignBudgetOperation[] = [
      {
        create: {
          name: `${name} orçamento ${Date.now()}`.slice(0, 255),
          amountMicros: String(amountMicros),
          deliveryMethod: 'STANDARD',
          explicitlyShared: false,
        },
      },
    ];
    const budgetResponse = await this.client.mutateCampaignBudgets(id, budgetOperations);
    const budgetResourceName = this.resourceNamesOf(budgetResponse, 1, 'orçamento')[0];

    const created: PerformanceMaxCreated = { budgetResourceName };
    try {
      const campaignOperations: CampaignOperation[] = [
        {
          create: {
            name,
            campaignBudget: budgetResourceName,
            advertisingChannelType: 'PERFORMANCE_MAX',
            status: campaignStatus,
            containsEuPoliticalAdvertising: 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING',
            urlExpansionOptOut: false,
            ...pmaxBiddingStrategyOf(strategy),
            ...(startDate ? { startDate } : {}),
            ...(endDate ? { endDate } : {}),
          },
        },
      ];
      const campaignResponse = await this.client.mutateCampaigns(id, campaignOperations);
      const campaignResourceName = this.resourceNamesOf(campaignResponse, 1, 'campanha')[0];
      created.campaignResourceName = campaignResourceName;

      const textAssets = await this.createTextAssets(id, texts);

      const assetGroupOperations: AssetGroupOperation[] = [
        {
          create: {
            campaign: campaignResourceName,
            name: `${name} asset group`.slice(0, 128),
            finalUrls: [finalUrl],
            status: 'PAUSED',
          },
        },
      ];
      const assetGroupResponse = await this.client.mutateAssetGroups(id, assetGroupOperations);
      const assetGroupResourceName = this.resourceNamesOf(assetGroupResponse, 1, 'asset group')[0];
      created.assetGroupResourceName = assetGroupResourceName;

      const links = this.assetGroupAssetOperations(assetGroupResourceName, textAssets, images);
      await this.client.mutateAssetGroupAssets(id, links);

      if (searchThemes.length > 0) {
        await this.assetGroupSignals(assetGroupResourceName, searchThemes);
      }
      if (conversionActionId) {
        await this.setCampaignConversionGoal(campaignResourceName, conversionActionId);
      }

      await this.client.mutateAssetGroups(id, [
        { update: { resourceName: assetGroupResourceName, status: 'ENABLED' }, updateMask: 'status' },
      ]);

      this.logger.log(`Performance Max campaign ${campaignResourceName} created on ${id} with ${links.length} linked assets`);
      return {
        customerId: id,
        campaignId: idFromResourceName(campaignResourceName),
        campaignResourceName,
        budgetResourceName,
        assetGroupId: idFromResourceName(assetGroupResourceName),
        assetGroupResourceName,
        name,
        status: campaignStatus,
        assetGroupStatus: 'ENABLED',
        advertisingChannelType: 'PERFORMANCE_MAX',
        biddingStrategy: strategy,
        startDate,
        endDate,
        dailyBudgetMicros: amountMicros,
        dailyBudgetCents: dto.dailyBudgetCents,
        finalUrl,
        textAssets,
        imageAssets: images,
        linkedAssets: links.length,
        searchThemes,
        conversionActionId,
      };
    } catch (error) {
      await this.discardPerformanceMax(id, created);
      throw error;
    }
  }

  async uploadImageAsset(customerId: string | undefined, input: UploadImageAssetDto): Promise<UploadedImageAsset> {
    const id = this.client.resolveCustomerId(customerId);
    const name = input?.name?.trim() ?? '';
    if (!name) throw new BadRequestException('O nome do ativo de imagem é obrigatório.');
    if (name.length > 255) throw new BadRequestException('O nome do ativo de imagem pode ter no máximo 255 caracteres.');
    const data = this.base64Of(input?.bytes ?? '');
    const operations: AssetOperation[] = [{ create: { name, type: 'IMAGE', imageAsset: { data } } }];
    const response = await this.client.mutateAssets(id, operations);
    const resourceName = this.resourceNamesOf(response, 1, 'ativo de imagem')[0];
    this.logger.log(`Image asset ${resourceName} uploaded to ${id}`);
    return { customerId: id, assetId: idFromResourceName(resourceName), resourceName, name };
  }

  async assetGroupSignals(assetGroupResourceName: string, searchThemes: string[]): Promise<AdsAssetGroupSignals> {
    const { customerId, resourceName } = this.parseResourceName(assetGroupResourceName, 'assetGroups', 'assetGroupResourceName');
    const themes = this.searchThemesOf(searchThemes);
    if (themes.length === 0) {
      throw new BadRequestException('Informe pelo menos um tema de busca para registrar os sinais do asset group.');
    }
    const operations: AssetGroupSignalOperation[] = themes.map((text) => ({
      create: { assetGroup: resourceName, searchTheme: { text } },
    }));
    const response = await this.client.mutateAssetGroupSignals(customerId, operations);
    const resourceNames = this.resourceNamesOf(response, themes.length, 'sinais do asset group');
    this.logger.log(`Asset group ${resourceName} received ${themes.length} search theme signals`);
    return { assetGroupResourceName: resourceName, searchThemes: themes, resourceNames };
  }

  async listConversionActions(customerId?: string): Promise<AdsConversionAction[]> {
    const id = this.client.resolveCustomerId(customerId);
    const query = `SELECT ${CONVERSION_ACTION_FIELDS} FROM conversion_action`;
    const rows = await this.client.search<ConversionActionRow>(id, query);
    return rows.map((row) => {
      const action = row.conversionAction;
      const actionId = action?.id ?? '';
      return {
        customerId: id,
        conversionActionId: actionId,
        resourceName: action?.resourceName ?? `customers/${id}/conversionActions/${actionId}`,
        name: action?.name ?? null,
        status: action?.status ?? null,
        type: action?.type ?? null,
      };
    });
  }

  async setCampaignConversionGoal(campaignResourceName: string, conversionActionId: string): Promise<AdsCampaignConversionGoal> {
    const { customerId, id: campaignId } = this.parseResourceName(campaignResourceName, 'campaigns', 'campaignResourceName');
    const actionId = this.numericIdOf(conversionActionId, 'conversionActionId');
    const query = `SELECT ${CONVERSION_GOAL_FIELDS} FROM conversion_action WHERE conversion_action.id = ${actionId} LIMIT 1`;
    const rows = await this.client.search<ConversionActionRow>(customerId, query, { maxPages: 1 });
    const action = rows[0]?.conversionAction;
    if (!action) {
      throw new NotFoundException(`A ação de conversão ${actionId} não existe na conta ${customerId}.`);
    }
    const category = this.goalEnumOf<GoogleAdsConversionActionCategory>(action.category, 'category', actionId);
    const origin = this.goalEnumOf<GoogleAdsConversionOrigin>(action.origin, 'origin', actionId);
    const resourceName = `customers/${customerId}/campaignConversionGoals/${campaignId}~${category}~${origin}`;
    const operations: CampaignConversionGoalOperation[] = [{ update: { resourceName, biddable: true }, updateMask: 'biddable' }];
    await this.client.mutateCampaignConversionGoals(customerId, operations);
    this.logger.log(`Campaign ${campaignId} now bids on ${category}/${origin} from conversion action ${actionId}`);
    return {
      customerId,
      campaignResourceName: `customers/${customerId}/campaigns/${campaignId}`,
      conversionActionId: actionId,
      category,
      origin,
      resourceName,
      biddable: true,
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

  private async createTextAssets(customerId: string, texts: PerformanceMaxTexts): Promise<PmaxTextAssetResourceNames> {
    const values = [...texts.headlines, ...texts.longHeadlines, ...texts.descriptions, texts.businessName];
    const operations: AssetOperation[] = values.map((text) => ({ create: { type: 'TEXT', textAsset: { text } } }));
    const response = await this.client.mutateAssets(customerId, operations);
    const names = this.resourceNamesOf(response, values.length, 'ativos de texto');
    const headlineEnd = texts.headlines.length;
    const longHeadlineEnd = headlineEnd + texts.longHeadlines.length;
    const descriptionEnd = longHeadlineEnd + texts.descriptions.length;
    return {
      headlines: names.slice(0, headlineEnd),
      longHeadlines: names.slice(headlineEnd, longHeadlineEnd),
      descriptions: names.slice(longHeadlineEnd, descriptionEnd),
      businessName: names[descriptionEnd],
    };
  }

  private assetGroupAssetOperations(
    assetGroup: string,
    texts: PmaxTextAssetResourceNames,
    images: PmaxImageAssetResourceNames,
  ): AssetGroupAssetOperation[] {
    const link = (asset: string, fieldType: GoogleAdsAssetFieldType): AssetGroupAssetOperation => ({ create: { assetGroup, asset, fieldType } });
    return [
      ...texts.headlines.map((asset) => link(asset, 'HEADLINE')),
      ...texts.longHeadlines.map((asset) => link(asset, 'LONG_HEADLINE')),
      ...texts.descriptions.map((asset) => link(asset, 'DESCRIPTION')),
      link(texts.businessName, 'BUSINESS_NAME'),
      ...images.marketing.map((asset) => link(asset, 'MARKETING_IMAGE')),
      ...images.squareMarketing.map((asset) => link(asset, 'SQUARE_MARKETING_IMAGE')),
      ...images.logo.map((asset) => link(asset, 'LOGO')),
    ];
  }

  private async discardPerformanceMax(customerId: string, created: PerformanceMaxCreated): Promise<void> {
    if (created.assetGroupResourceName) {
      await this.discard('asset group', () => this.client.mutateAssetGroups(customerId, [{ remove: created.assetGroupResourceName as string }]));
    }
    if (created.campaignResourceName) {
      await this.discard('campanha', () => this.client.mutateCampaigns(customerId, [{ remove: created.campaignResourceName as string }]));
    }
    await this.discard('orçamento', () => this.client.mutateCampaignBudgets(customerId, [{ remove: created.budgetResourceName }]));
  }

  private async discard(label: string, run: () => Promise<GoogleAdsMutateResponse>): Promise<void> {
    try {
      await run();
      this.logger.warn(`Rollback da Performance Max removeu ${label}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Rollback da Performance Max não conseguiu remover ${label}: ${message}`);
    }
  }

  private performanceMaxTexts(dto: CreatePerformanceMaxCampaignDto): PerformanceMaxTexts {
    const headlines = this.textList(dto.headlines, 'headlines');
    if (headlines.length < PMAX_TEXT_LIMITS.headlinesMin || headlines.length > PMAX_TEXT_LIMITS.headlinesMax) {
      throw new BadRequestException(
        `A campanha Performance Max exige de ${PMAX_TEXT_LIMITS.headlinesMin} a ${PMAX_TEXT_LIMITS.headlinesMax} headlines, mas foram enviadas ${headlines.length}.`,
      );
    }
    headlines.forEach((text, index) => this.assertLength(text, PMAX_TEXT_LIMITS.headlineMaxLength, `headlines[${index}]`));

    const longHeadlines = this.textList(dto.longHeadlines, 'longHeadlines');
    if (longHeadlines.length < PMAX_TEXT_LIMITS.longHeadlinesMin || longHeadlines.length > PMAX_TEXT_LIMITS.longHeadlinesMax) {
      throw new BadRequestException(
        `A campanha Performance Max exige de ${PMAX_TEXT_LIMITS.longHeadlinesMin} a ${PMAX_TEXT_LIMITS.longHeadlinesMax} long headlines, mas foram enviadas ${longHeadlines.length}.`,
      );
    }
    longHeadlines.forEach((text, index) => this.assertLength(text, PMAX_TEXT_LIMITS.longHeadlineMaxLength, `longHeadlines[${index}]`));

    const descriptions = this.textList(dto.descriptions, 'descriptions');
    if (descriptions.length < PMAX_TEXT_LIMITS.descriptionsMin || descriptions.length > PMAX_TEXT_LIMITS.descriptionsMax) {
      throw new BadRequestException(
        `A campanha Performance Max exige de ${PMAX_TEXT_LIMITS.descriptionsMin} a ${PMAX_TEXT_LIMITS.descriptionsMax} descriptions, mas foram enviadas ${descriptions.length}.`,
      );
    }
    descriptions.forEach((text, index) => {
      const max = index === 0 ? PMAX_TEXT_LIMITS.firstDescriptionMaxLength : PMAX_TEXT_LIMITS.descriptionMaxLength;
      this.assertLength(text, max, `descriptions[${index}]`);
    });

    const businessName = dto.businessName?.trim() ?? '';
    if (!businessName) {
      throw new BadRequestException('A campanha Performance Max exige exatamente 1 business name, e ele veio vazio.');
    }
    this.assertLength(businessName, PMAX_TEXT_LIMITS.businessNameMaxLength, 'businessName');

    return { headlines, longHeadlines, descriptions, businessName };
  }

  private performanceMaxImages(customerId: string, images: PerformanceMaxImagesDto | undefined): PmaxImageAssetResourceNames {
    if (!images) {
      throw new BadRequestException('images é obrigatório: a campanha Performance Max precisa de imagens já enviadas como ativos.');
    }
    return {
      marketing: this.imageGroup(customerId, images.marketing, 'images.marketing', 'MARKETING_IMAGE', PMAX_IMAGE_LIMITS.marketingMin, PMAX_IMAGE_LIMITS.marketingMax),
      squareMarketing: this.imageGroup(
        customerId,
        images.squareMarketing,
        'images.squareMarketing',
        'SQUARE_MARKETING_IMAGE',
        PMAX_IMAGE_LIMITS.squareMarketingMin,
        PMAX_IMAGE_LIMITS.squareMarketingMax,
      ),
      logo: this.imageGroup(customerId, images.logo, 'images.logo', 'LOGO', PMAX_IMAGE_LIMITS.logoMin, PMAX_IMAGE_LIMITS.logoMax),
    };
  }

  private imageGroup(
    customerId: string,
    values: string[] | undefined,
    field: string,
    fieldType: GoogleAdsAssetFieldType,
    min: number,
    max: number,
  ): string[] {
    const list = (values ?? []).map((value) => this.assetResourceNameOf(customerId, value, field));
    if (list.length < min) {
      throw new BadRequestException(`A campanha Performance Max exige pelo menos ${min} imagem ${fieldType} em ${field}.`);
    }
    if (list.length > max) {
      throw new BadRequestException(`A campanha Performance Max aceita no máximo ${max} imagens ${fieldType} em ${field}.`);
    }
    return list;
  }

  private assetResourceNameOf(customerId: string, value: string, field: string): string {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw) throw new BadRequestException(`${field} não pode ter item vazio.`);
    if (ASSET_ID.test(raw)) return `customers/${customerId}/assets/${raw}`;
    const match = /^customers\/(\d{10})\/assets\/(\d{1,19})$/.exec(raw);
    if (!match) {
      throw new BadRequestException(`${field} precisa conter o id numérico do ativo ou o resource name customers/{customerId}/assets/{assetId}.`);
    }
    if (match[1] !== customerId) {
      throw new BadRequestException(`${field} aponta para a conta ${match[1]}, diferente da conta ${customerId} da campanha.`);
    }
    return raw;
  }

  private searchThemesOf(values: string[]): string[] {
    const themes = this.textList(values, 'searchThemes');
    const unique = [...new Set(themes)];
    if (unique.length > SEARCH_THEMES_MAX) {
      throw new BadRequestException(`O asset group aceita no máximo ${SEARCH_THEMES_MAX} temas de busca, mas foram enviados ${unique.length}.`);
    }
    unique.forEach((text, index) => this.assertLength(text, SEARCH_THEME_MAX_LENGTH, `searchThemes[${index}]`));
    return unique;
  }

  private textList(values: string[] | undefined, field: string): string[] {
    if (values !== undefined && !Array.isArray(values)) {
      throw new BadRequestException(`${field} precisa ser uma lista de textos.`);
    }
    return (values ?? []).map((value) => (typeof value === 'string' ? value.trim() : '')).filter((value) => value.length > 0);
  }

  private assertLength(text: string, max: number, field: string): void {
    if (text.length > max) {
      throw new BadRequestException(`${field} pode ter no máximo ${max} caracteres, mas tem ${text.length}.`);
    }
  }

  private finalUrlOf(value: string): string {
    const raw = value?.trim() ?? '';
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      throw new BadRequestException('finalUrl precisa ser uma url absoluta começando com http ou https.');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new BadRequestException('finalUrl precisa ser uma url absoluta começando com http ou https.');
    }
    return raw;
  }

  private base64Of(value: string): string {
    const raw = (value ?? '').trim().replace(DATA_URL, '').replace(/\s+/g, '');
    if (!raw) {
      throw new BadRequestException('bytes é obrigatório: envie a imagem codificada em base64.');
    }
    if (raw.length % 4 !== 0 || !BASE64.test(raw)) {
      throw new BadRequestException('bytes precisa ser a imagem codificada em base64.');
    }
    return raw;
  }

  private resourceNamesOf(response: GoogleAdsMutateResponse, expected: number, label: string): string[] {
    const names = (response.results ?? []).map((result) => result.resourceName ?? '');
    if (names.length !== expected || names.some((name) => name.length === 0)) {
      throw new BadRequestException(`O Google Ads não devolveu o resource name de ${label}.`);
    }
    return names;
  }

  private parseResourceName(value: string, collection: string, field: string): { customerId: string; id: string; resourceName: string } {
    const raw = value?.trim() ?? '';
    const match = new RegExp(`^customers/(\\d{10})/${collection}/(\\d{1,19})$`).exec(raw);
    if (!match) {
      throw new BadRequestException(`${field} precisa estar no formato customers/{customerId}/${collection}/{id}.`);
    }
    return { customerId: match[1], id: match[2], resourceName: raw };
  }

  private numericIdOf(value: string, field: string): string {
    const trimmed = value?.trim() ?? '';
    const normalized = trimmed.includes('/') ? idFromResourceName(trimmed) : trimmed;
    if (!CAMPAIGN_ID.test(normalized)) throw new BadRequestException(`${field} precisa ser numérico.`);
    return normalized;
  }

  private goalEnumOf<T extends string>(value: string | undefined, field: string, actionId: string): T {
    if (!value || value === 'UNSPECIFIED' || value === 'UNKNOWN') {
      throw new BadRequestException(
        `A ação de conversão ${actionId} não trouxe ${field}, então a meta de conversão da campanha não pode ser montada.`,
      );
    }
    return value as T;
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
