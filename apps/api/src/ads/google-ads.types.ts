import type { GoogleRpcStatus } from './google-ads.errors.js';

export type {
  GoogleAdsErrorBody,
  GoogleAdsErrorDetail,
  GoogleAdsErrorEntry,
  GoogleAdsErrorPayload,
  GoogleAdsFailure,
  GoogleAdsFieldPathElement,
  GoogleAdsPolicyTopicEntry,
  GoogleAdsPolicyViolationKey,
  GoogleAdsWireErrorDetails,
  GoogleRpcStatus,
  ProtoDuration,
} from './google-ads.errors.js';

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
export type GoogleAdsCampaignServingStatus = 'UNSPECIFIED' | 'UNKNOWN' | 'SERVING' | 'NONE' | 'ENDED' | 'PENDING' | 'SUSPENDED';
export type GoogleAdsBudgetDeliveryMethod = 'UNSPECIFIED' | 'UNKNOWN' | 'STANDARD' | 'ACCELERATED';
export type GoogleAdsBudgetPeriod = 'UNSPECIFIED' | 'UNKNOWN' | 'DAILY' | 'CUSTOM_PERIOD' | 'FIXED_DAILY';
export type GoogleAdsCustomerStatus = 'UNSPECIFIED' | 'UNKNOWN' | 'ENABLED' | 'CANCELED' | 'SUSPENDED' | 'CLOSED';
export type GoogleAdsBiddingStrategyType =
  | 'UNSPECIFIED'
  | 'UNKNOWN'
  | 'MANUAL_CPC'
  | 'MANUAL_CPM'
  | 'MANUAL_CPV'
  | 'MAXIMIZE_CLICKS'
  | 'MAXIMIZE_CONVERSIONS'
  | 'MAXIMIZE_CONVERSION_VALUE'
  | 'TARGET_CPA'
  | 'TARGET_IMPRESSION_SHARE'
  | 'TARGET_ROAS'
  | 'TARGET_SPEND';
export type GoogleAdsEuPoliticalAdvertisingStatus =
  | 'UNSPECIFIED'
  | 'UNKNOWN'
  | 'CONTAINS_EU_POLITICAL_ADVERTISING'
  | 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING';
export type GoogleAdsResponseContentType = 'UNSPECIFIED' | 'RESOURCE_NAME_ONLY' | 'MUTABLE_RESOURCE';

export interface GoogleAdsSearchRequest {
  query: string;
  pageSize?: number;
  pageToken?: string;
  returnTotalResultsCount?: boolean;
}

export interface GoogleAdsSearchStreamRequest {
  query: string;
}

export interface GoogleAdsMutateRequest<TOperation> {
  operations: TOperation[];
  partialFailure: boolean;
  validateOnly: boolean;
  responseContentType?: GoogleAdsResponseContentType;
}

export interface GoogleOauthRefreshRequest {
  client_id: string;
  client_secret: string;
  refresh_token: string;
  grant_type: 'refresh_token';
}

export interface GoogleOauthTokenResponse {
  access_token?: string;
  expires_in?: number;
  token_type?: string;
  scope?: string;
}

export interface GoogleOauthErrorResponse {
  error?: string;
  error_description?: string;
}

export interface GoogleAdsSearchResponse<TRow> {
  results?: TRow[];
  nextPageToken?: string;
  totalResultsCount?: string;
  fieldMask?: string;
  queryResourceConsumption?: string;
}

export interface GoogleAdsSearchStreamChunk<TRow> {
  results?: TRow[];
  fieldMask?: string;
  requestId?: string;
  queryResourceConsumption?: string;
  error?: GoogleRpcStatus;
}

export type GoogleAdsSearchStreamResponse<TRow> = GoogleAdsSearchStreamChunk<TRow>[];

export interface GoogleAdsMutateResult {
  resourceName?: string;
  campaign?: GoogleAdsCampaignFields;
  campaignBudget?: GoogleAdsCampaignBudgetFields;
}

export interface GoogleAdsMutateResponse {
  results?: GoogleAdsMutateResult[];
  partialFailureError?: GoogleRpcStatus;
}

export interface ListAccessibleCustomersResponse {
  resourceNames?: string[];
}

export interface CampaignNetworkSettings {
  targetGoogleSearch: boolean;
  targetSearchNetwork: boolean;
  targetContentNetwork: boolean;
  targetPartnerSearchNetwork: boolean;
}

export interface CampaignBudgetCreate {
  name: string;
  amountMicros: string;
  deliveryMethod: GoogleAdsBudgetDeliveryMethod;
  explicitlyShared: boolean;
  period?: GoogleAdsBudgetPeriod;
}

export interface CampaignBudgetUpdate {
  resourceName: string;
  amountMicros?: string;
  name?: string;
  deliveryMethod?: GoogleAdsBudgetDeliveryMethod;
}

export interface CampaignBudgetOperation {
  create?: CampaignBudgetCreate;
  update?: CampaignBudgetUpdate;
  updateMask?: string;
  remove?: string;
}

export interface CampaignCreate {
  name: string;
  campaignBudget: string;
  advertisingChannelType: AdsChannelType;
  status: GoogleAdsCampaignStatus;
  containsEuPoliticalAdvertising?: GoogleAdsEuPoliticalAdvertisingStatus;
  networkSettings?: CampaignNetworkSettings;
  startDate?: string;
  endDate?: string;
  manualCpc?: Record<string, never>;
  targetSpend?: Record<string, never>;
  maximizeConversions?: Record<string, never>;
}

export interface CampaignUpdate {
  resourceName: string;
  status?: GoogleAdsCampaignStatus;
  name?: string;
  startDate?: string;
  endDate?: string;
  campaignBudget?: string;
}

export interface CampaignOperation {
  create?: CampaignCreate;
  update?: CampaignUpdate;
  updateMask?: string;
  remove?: string;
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
  servingStatus?: GoogleAdsCampaignServingStatus;
  advertisingChannelType?: AdsChannelType;
  biddingStrategyType?: GoogleAdsBiddingStrategyType;
  startDate?: string;
  endDate?: string;
  campaignBudget?: string;
  networkSettings?: Partial<CampaignNetworkSettings>;
  containsEuPoliticalAdvertising?: GoogleAdsEuPoliticalAdvertisingStatus;
}

export interface GoogleAdsCampaignBudgetFields {
  resourceName?: string;
  id?: string;
  name?: string;
  amountMicros?: string;
  deliveryMethod?: GoogleAdsBudgetDeliveryMethod;
  explicitlyShared?: boolean;
  period?: GoogleAdsBudgetPeriod;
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

export interface AdsIntegrationStatus {
  apiVersion: string;
  credentialsConfigured: boolean;
  operationalAccountConfigured: boolean;
  loginCustomerId: string | null;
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
  advertisingChannelType: AdsChannelType | null;
  startDate: string | null;
  endDate: string | null;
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
  advertisingChannelType: AdsChannelType;
  biddingStrategy: AdsBiddingStrategy;
  startDate: string | null;
  endDate: string | null;
  dailyBudgetMicros: number;
  dailyBudgetCents: number;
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

export interface AdsMetricsTotals {
  impressions: number;
  clicks: number;
  costMicros: number;
  costCents: number;
  reach: number | null;
}

export interface AdsMetricsReport {
  customerId: string;
  startDate: string;
  endDate: string;
  granularity: AdsMetricsGranularity;
  reachAvailable: boolean;
  totals: AdsMetricsTotals;
  rows: AdsCampaignMetrics[];
}
