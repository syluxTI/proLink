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

export const ADS_PMAX_BIDDING_STRATEGIES = ['MAXIMIZE_CONVERSIONS', 'MAXIMIZE_CONVERSION_VALUE'] as const;

export const ADS_METRICS_GRANULARITY = ['TOTAL', 'DAILY'] as const;

export const PMAX_TEXT_LIMITS = {
  headlineMaxLength: 30,
  headlinesMin: 3,
  headlinesMax: 15,
  longHeadlineMaxLength: 90,
  longHeadlinesMin: 1,
  longHeadlinesMax: 5,
  firstDescriptionMaxLength: 60,
  descriptionMaxLength: 90,
  descriptionsMin: 2,
  descriptionsMax: 5,
  businessNameMaxLength: 25,
} as const;

export const PMAX_IMAGE_LIMITS = {
  marketingMin: 1,
  marketingMax: 20,
  squareMarketingMin: 1,
  squareMarketingMax: 20,
  logoMin: 1,
  logoMax: 5,
} as const;

export type AdsChannelType = (typeof ADS_CHANNEL_TYPES)[number];
export type AdsBiddingStrategy = (typeof ADS_BIDDING_STRATEGIES)[number];
export type AdsPmaxBiddingStrategy = (typeof ADS_PMAX_BIDDING_STRATEGIES)[number];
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
export type GoogleAdsAssetType =
  | 'UNSPECIFIED'
  | 'UNKNOWN'
  | 'YOUTUBE_VIDEO'
  | 'MEDIA_BUNDLE'
  | 'IMAGE'
  | 'TEXT'
  | 'CALL_TO_ACTION'
  | 'SITELINK'
  | 'CALLOUT';
export type GoogleAdsAssetFieldType =
  | 'UNSPECIFIED'
  | 'UNKNOWN'
  | 'HEADLINE'
  | 'LONG_HEADLINE'
  | 'DESCRIPTION'
  | 'BUSINESS_NAME'
  | 'MARKETING_IMAGE'
  | 'SQUARE_MARKETING_IMAGE'
  | 'PORTRAIT_MARKETING_IMAGE'
  | 'LOGO'
  | 'LANDSCAPE_LOGO'
  | 'YOUTUBE_VIDEO'
  | 'CALL_TO_ACTION_SELECTION';
export type GoogleAdsAssetGroupStatus = 'UNSPECIFIED' | 'UNKNOWN' | 'ENABLED' | 'PAUSED' | 'REMOVED';
export type GoogleAdsAssetLinkStatus = 'UNSPECIFIED' | 'UNKNOWN' | 'ENABLED' | 'PAUSED' | 'REMOVED';
export type GoogleAdsConversionActionStatus = 'UNSPECIFIED' | 'UNKNOWN' | 'ENABLED' | 'REMOVED' | 'HIDDEN';
export type GoogleAdsConversionActionType =
  | 'UNSPECIFIED'
  | 'UNKNOWN'
  | 'AD_CALL'
  | 'CLICK_TO_CALL'
  | 'GOOGLE_PLAY_DOWNLOAD'
  | 'GOOGLE_PLAY_IN_APP_PURCHASE'
  | 'UPLOAD_CALLS'
  | 'UPLOAD_CLICKS'
  | 'WEBPAGE'
  | 'WEBSITE_CALL'
  | 'FIREBASE_ANDROID_FIRST_OPEN'
  | 'GOOGLE_ANALYTICS_4_CUSTOM'
  | 'GOOGLE_ANALYTICS_4_PURCHASE';
export type GoogleAdsConversionActionCategory =
  | 'UNSPECIFIED'
  | 'UNKNOWN'
  | 'DEFAULT'
  | 'PAGE_VIEW'
  | 'PURCHASE'
  | 'SIGNUP'
  | 'LEAD'
  | 'DOWNLOAD'
  | 'ADD_TO_CART'
  | 'BEGIN_CHECKOUT'
  | 'SUBSCRIBE_PAID'
  | 'PHONE_CALL_LEAD'
  | 'IMPORTED_LEAD'
  | 'SUBMIT_LEAD_FORM'
  | 'BOOK_APPOINTMENT'
  | 'REQUEST_QUOTE'
  | 'GET_DIRECTIONS'
  | 'OUTBOUND_CLICK'
  | 'CONTACT'
  | 'ENGAGEMENT'
  | 'STORE_VISIT'
  | 'STORE_SALE'
  | 'QUALIFIED_LEAD'
  | 'CONVERTED_LEAD';
export type GoogleAdsConversionOrigin =
  | 'UNSPECIFIED'
  | 'UNKNOWN'
  | 'WEBSITE'
  | 'GOOGLE_HOSTED'
  | 'APP'
  | 'CALL_FROM_ADS'
  | 'STORE'
  | 'YOUTUBE_HOSTED';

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
  asset?: GoogleAdsAssetFields;
  assetGroup?: GoogleAdsAssetGroupFields;
  assetGroupAsset?: GoogleAdsAssetGroupAssetFields;
  assetGroupSignal?: GoogleAdsAssetGroupSignalFields;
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
  maximizeConversionValue?: Record<string, never>;
  urlExpansionOptOut?: boolean;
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

export interface TextAssetInfo {
  text: string;
}

export interface ImageDimension {
  heightPixels?: string;
  widthPixels?: string;
  url?: string;
}

export interface ImageAssetInfo {
  data?: string;
  fileSize?: string;
  mimeType?: string;
  fullSize?: ImageDimension;
}

export interface AssetCreate {
  resourceName?: string;
  name?: string;
  type: GoogleAdsAssetType;
  textAsset?: TextAssetInfo;
  imageAsset?: ImageAssetInfo;
}

export interface AssetUpdate {
  resourceName: string;
  name?: string;
}

export interface AssetOperation {
  create?: AssetCreate;
  update?: AssetUpdate;
  updateMask?: string;
}

export interface AssetGroupCreate {
  resourceName?: string;
  campaign: string;
  name: string;
  finalUrls: string[];
  finalMobileUrls?: string[];
  status: GoogleAdsAssetGroupStatus;
  path1?: string;
  path2?: string;
}

export interface AssetGroupUpdate {
  resourceName: string;
  name?: string;
  status?: GoogleAdsAssetGroupStatus;
  finalUrls?: string[];
  finalMobileUrls?: string[];
}

export interface AssetGroupOperation {
  create?: AssetGroupCreate;
  update?: AssetGroupUpdate;
  updateMask?: string;
  remove?: string;
}

export interface AssetGroupAssetCreate {
  resourceName?: string;
  assetGroup: string;
  asset: string;
  fieldType: GoogleAdsAssetFieldType;
  status?: GoogleAdsAssetLinkStatus;
}

export interface AssetGroupAssetUpdate {
  resourceName: string;
  status?: GoogleAdsAssetLinkStatus;
}

export interface AssetGroupAssetOperation {
  create?: AssetGroupAssetCreate;
  update?: AssetGroupAssetUpdate;
  updateMask?: string;
  remove?: string;
}

export interface SearchThemeInfo {
  text: string;
}

export interface AudienceInfo {
  audience: string;
}

export interface AssetGroupSignalCreate {
  assetGroup: string;
  searchTheme?: SearchThemeInfo;
  audience?: AudienceInfo;
}

export interface AssetGroupSignalOperation {
  create?: AssetGroupSignalCreate;
  remove?: string;
}

export interface CampaignConversionGoalUpdate {
  resourceName: string;
  biddable: boolean;
}

export interface CampaignConversionGoalOperation {
  update: CampaignConversionGoalUpdate;
  updateMask: string;
}

export interface GoogleAdsAssetFields {
  resourceName?: string;
  id?: string;
  name?: string;
  type?: GoogleAdsAssetType;
  textAsset?: TextAssetInfo;
  imageAsset?: ImageAssetInfo;
}

export interface GoogleAdsAssetGroupFields {
  resourceName?: string;
  id?: string;
  name?: string;
  campaign?: string;
  finalUrls?: string[];
  status?: GoogleAdsAssetGroupStatus;
}

export interface GoogleAdsAssetGroupAssetFields {
  resourceName?: string;
  assetGroup?: string;
  asset?: string;
  fieldType?: GoogleAdsAssetFieldType;
  status?: GoogleAdsAssetLinkStatus;
}

export interface GoogleAdsAssetGroupSignalFields {
  resourceName?: string;
  assetGroup?: string;
  searchTheme?: SearchThemeInfo;
}

export interface GoogleAdsConversionActionFields {
  resourceName?: string;
  id?: string;
  name?: string;
  status?: GoogleAdsConversionActionStatus;
  type?: GoogleAdsConversionActionType;
  category?: GoogleAdsConversionActionCategory;
  origin?: GoogleAdsConversionOrigin;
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

export interface ConversionActionRow {
  conversionAction?: GoogleAdsConversionActionFields;
}

export interface AssetGroupRow {
  assetGroup?: GoogleAdsAssetGroupFields;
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

export interface PmaxTextAssetResourceNames {
  headlines: string[];
  longHeadlines: string[];
  descriptions: string[];
  businessName: string;
}

export interface PmaxImageAssetResourceNames {
  marketing: string[];
  squareMarketing: string[];
  logo: string[];
}

export interface CreatedPerformanceMaxCampaign {
  customerId: string;
  campaignId: string;
  campaignResourceName: string;
  budgetResourceName: string;
  assetGroupId: string;
  assetGroupResourceName: string;
  name: string;
  status: GoogleAdsCampaignStatus;
  assetGroupStatus: GoogleAdsAssetGroupStatus;
  advertisingChannelType: 'PERFORMANCE_MAX';
  biddingStrategy: AdsPmaxBiddingStrategy;
  startDate: string | null;
  endDate: string | null;
  dailyBudgetMicros: number;
  dailyBudgetCents: number;
  finalUrl: string;
  textAssets: PmaxTextAssetResourceNames;
  imageAssets: PmaxImageAssetResourceNames;
  linkedAssets: number;
  searchThemes: string[];
  conversionActionId: string | null;
}

export interface UploadedImageAsset {
  customerId: string;
  assetId: string;
  resourceName: string;
  name: string;
}

export interface AdsConversionAction {
  customerId: string;
  conversionActionId: string;
  resourceName: string;
  name: string | null;
  status: GoogleAdsConversionActionStatus | null;
  type: GoogleAdsConversionActionType | null;
}

export interface AdsAssetGroupSignals {
  assetGroupResourceName: string;
  searchThemes: string[];
  resourceNames: string[];
}

export interface AdsCampaignConversionGoal {
  customerId: string;
  campaignResourceName: string;
  conversionActionId: string;
  category: GoogleAdsConversionActionCategory;
  origin: GoogleAdsConversionOrigin;
  resourceName: string;
  biddable: boolean;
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
