import type { GoogleRpcStatus } from './google-ads.errors.js';

export const ADS_CHANNEL_TYPES = [
  'SEARCH',
  'DISPLAY',
  'VIDEO',
  'DEMAND_GEN',
  'PERFORMANCE_MAX',
  'MULTI_CHANNEL',
  'SHOPPING',
] as const;

export const ADS_BIDDING_STRATEGIES = ['MANUAL_CPC', 'MAXIMIZE_CLICKS', 'MAXIMIZE_CONVERSIONS'] as const;

export const ADS_METRICS_GRANULARITY = ['TOTAL', 'DAILY'] as const;

export type AdsChannelType = (typeof ADS_CHANNEL_TYPES)[number];
export type AdsBiddingStrategy = (typeof ADS_BIDDING_STRATEGIES)[number];
export type AdsMetricsGranularity = (typeof ADS_METRICS_GRANULARITY)[number];

export type GoogleAdsCampaignStatus = 'UNSPECIFIED' | 'UNKNOWN' | 'ENABLED' | 'PAUSED' | 'REMOVED';
export type GoogleAdsBudgetDeliveryMethod = 'STANDARD' | 'ACCELERATED';
export type GoogleAdsCustomerStatus = 'UNSPECIFIED' | 'UNKNOWN' | 'ENABLED' | 'CANCELED' | 'SUSPENDED' | 'CLOSED';

export interface GoogleAdsSearchResponse<T> {
  results?: T[];
  nextPageToken?: string;
  totalResultsCount?: string;
  fieldMask?: string;
}

export interface GoogleAdsMutateResult {
  resourceName?: string;
}

export interface GoogleAdsMutateResponse {
  results?: GoogleAdsMutateResult[];
  partialFailureError?: GoogleRpcStatus;
}

export interface ListAccessibleCustomersResponse {
  resourceNames?: string[];
}

export interface GoogleAdsCustomerFields {
  resourceName?: string;
  id?: string;
  descriptiveName?: string;
  currencyCode?: string;
  timeZone?: string;
  manager?: boolean;
  testAccount?: boolean;
  status?: GoogleAdsCustomerStatus;
  autoTaggingEnabled?: boolean;
}

export interface GoogleAdsCampaignFields {
  resourceName?: string;
  id?: string;
  name?: string;
  status?: GoogleAdsCampaignStatus;
  advertisingChannelType?: string;
  startDateTime?: string;
  endDateTime?: string;
  campaignBudget?: string;
}

export interface GoogleAdsCampaignBudgetFields {
  resourceName?: string;
  id?: string;
  name?: string;
  amountMicros?: string;
  deliveryMethod?: GoogleAdsBudgetDeliveryMethod;
}

export interface GoogleAdsMetricsFields {
  impressions?: string;
  clicks?: string;
  costMicros?: string;
  ctr?: number;
  averageCpc?: string;
  uniqueUsers?: string;
  averageImpressionFrequencyPerUser?: number;
}

export interface GoogleAdsSegmentFields {
  date?: string;
}

export interface CustomerRow {
  customer?: GoogleAdsCustomerFields;
}

export interface CampaignRow {
  campaign?: GoogleAdsCampaignFields;
  campaignBudget?: GoogleAdsCampaignBudgetFields;
  metrics?: GoogleAdsMetricsFields;
  segments?: GoogleAdsSegmentFields;
}

export interface AccessibleCustomer {
  resourceName: string;
  customerId: string;
}

export interface AdsAccountSummary {
  customerId: string;
  resourceName: string;
  descriptiveName: string | null;
  currencyCode: string | null;
  timeZone: string | null;
  manager: boolean;
  testAccount: boolean;
  status: GoogleAdsCustomerStatus | null;
  autoTaggingEnabled: boolean;
}

export interface AdsCampaignSummary {
  customerId: string;
  campaignId: string;
  resourceName: string;
  name: string | null;
  status: GoogleAdsCampaignStatus | null;
  advertisingChannelType: string | null;
  startDateTime: string | null;
  endDateTime: string | null;
  budgetResourceName: string | null;
  budgetName: string | null;
  dailyBudgetMicros: number | null;
  dailyBudgetCents: number | null;
}

export interface CreatedAdsCampaign {
  customerId: string;
  campaignId: string;
  campaignResourceName: string;
  budgetResourceName: string;
  name: string;
  status: GoogleAdsCampaignStatus;
  dailyBudgetMicros: number;
}

export interface AdsCampaignMetrics {
  campaignId: string;
  campaignName: string | null;
  status: GoogleAdsCampaignStatus | null;
  date: string | null;
  impressions: number;
  clicks: number;
  costMicros: number;
  costCents: number;
  ctr: number;
  averageCpcMicros: number;
  reach: number | null;
  averageFrequency: number | null;
}

export interface AdsMetricsReport {
  customerId: string;
  startDate: string;
  endDate: string;
  granularity: AdsMetricsGranularity;
  reachAvailable: boolean;
  totals: {
    impressions: number;
    clicks: number;
    costMicros: number;
    costCents: number;
    reach: number | null;
  };
  rows: AdsCampaignMetrics[];
}
