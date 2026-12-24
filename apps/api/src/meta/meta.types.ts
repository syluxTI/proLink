export const META_OBJECTIVES = [
  'OUTCOME_AWARENESS',
  'OUTCOME_TRAFFIC',
  'OUTCOME_ENGAGEMENT',
  'OUTCOME_LEADS',
  'OUTCOME_APP_PROMOTION',
  'OUTCOME_SALES',
] as const;
export type MetaObjective = (typeof META_OBJECTIVES)[number];

export const META_SPECIAL_AD_CATEGORIES = ['NONE', 'EMPLOYMENT', 'HOUSING', 'CREDIT', 'ISSUES_ELECTIONS_POLITICS', 'ONLINE_GAMBLING_AND_GAMING'] as const;
export type MetaSpecialAdCategory = (typeof META_SPECIAL_AD_CATEGORIES)[number];

export const META_OPTIMIZATION_GOALS = [
  'LINK_CLICKS',
  'LANDING_PAGE_VIEWS',
  'IMPRESSIONS',
  'REACH',
  'THRUPLAY',
  'POST_ENGAGEMENT',
  'OFFSITE_CONVERSIONS',
  'LEAD_GENERATION',
  'VALUE',
] as const;
export type MetaOptimizationGoal = (typeof META_OPTIMIZATION_GOALS)[number];

export const META_BILLING_EVENTS = ['IMPRESSIONS', 'LINK_CLICKS', 'THRUPLAY', 'PAGE_LIKES', 'POST_ENGAGEMENT'] as const;
export type MetaBillingEvent = (typeof META_BILLING_EVENTS)[number];

export const META_BID_STRATEGIES = ['LOWEST_COST_WITHOUT_CAP', 'LOWEST_COST_WITH_BID_CAP', 'COST_CAP', 'LOWEST_COST_WITH_MIN_ROAS'] as const;
export type MetaBidStrategy = (typeof META_BID_STRATEGIES)[number];

export const META_CALL_TO_ACTIONS = [
  'LEARN_MORE',
  'SHOP_NOW',
  'SIGN_UP',
  'SUBSCRIBE',
  'BOOK_TRAVEL',
  'CONTACT_US',
  'DOWNLOAD',
  'GET_OFFER',
  'WATCH_MORE',
  'SEND_MESSAGE',
  'APPLY_NOW',
  'NO_BUTTON',
] as const;
export type MetaCallToAction = (typeof META_CALL_TO_ACTIONS)[number];

export const META_PUBLISHER_PLATFORMS = ['facebook', 'instagram', 'audience_network', 'messenger', 'threads'] as const;
export type MetaPublisherPlatform = (typeof META_PUBLISHER_PLATFORMS)[number];

export type MetaEntityStatus = 'ACTIVE' | 'PAUSED' | 'DELETED' | 'ARCHIVED';

export interface MetaCityTarget {
  key: string;
  radiusKm?: number;
}

export interface MetaTargetingInput {
  countries?: string[];
  regionKeys?: string[];
  cityKeys?: string[];
  cityTargets?: MetaCityTarget[];
  ageMin?: number;
  ageMax?: number;
  genders?: number[];
  interestIds?: string[];
  localeIds?: number[];
  publisherPlatforms?: MetaPublisherPlatform[];
  facebookPositions?: string[];
  instagramPositions?: string[];
  devicePlatforms?: string[];
  excludedInterestIds?: string[];
}

export interface CreateCampaignInput {
  name: string;
  objective: MetaObjective;
  status?: MetaEntityStatus;
  specialAdCategories?: MetaSpecialAdCategory[];
  dailyBudgetCents?: number;
  lifetimeBudgetCents?: number;
  bidStrategy?: MetaBidStrategy;
  spendCapCents?: number;
  startTime?: string;
  stopTime?: string;
}

export interface CreateAdSetInput {
  name: string;
  campaignId: string;
  objective?: MetaObjective;
  optimizationGoal: MetaOptimizationGoal;
  billingEvent: MetaBillingEvent;
  dailyBudgetCents?: number;
  lifetimeBudgetCents?: number;
  bidStrategy?: MetaBidStrategy;
  bidAmountCents?: number;
  startTime?: string;
  endTime?: string;
  status?: MetaEntityStatus;
  destinationType?: string;
  targeting?: MetaTargetingInput;
  promotedPixelId?: string;
  promotedCustomEventType?: string;
  promotedPageId?: string;
}

export interface CreateVideoCreativeInput {
  name: string;
  videoId: string;
  message: string;
  title?: string;
  linkDescription?: string;
  link: string;
  callToAction?: MetaCallToAction;
  thumbnailUrl?: string;
  thumbnailHash?: string;
  pageId?: string;
  instagramUserId?: string;
  urlTags?: string;
}

export interface CreateLinkCreativeInput {
  name: string;
  message: string;
  link: string;
  headline?: string;
  description?: string;
  imageHash?: string;
  callToAction?: MetaCallToAction;
  pageId?: string;
  instagramUserId?: string;
  urlTags?: string;
}

export interface CreateAdInput {
  name: string;
  adSetId: string;
  creativeId: string;
  status?: MetaEntityStatus;
  trackingPixelId?: string;
}

export interface UploadVideoInput {
  name?: string;
  filePath?: string;
  fileUrl?: string;
  buffer?: Buffer;
  fileName?: string;
  contentType?: string;
}

export interface MetaInsightsRange {
  since?: string;
  until?: string;
  datePreset?: string;
  timeIncrement?: number | 'monthly' | 'all_days';
  maxPages?: number;
}

export interface MetaInsightsRequest {
  fields: string;
  level: 'campaign' | 'adset' | 'ad' | 'account';
  limit: number;
  time_range?: { since: string; until: string };
  date_preset?: string;
  time_increment?: number | 'monthly' | 'all_days';
  after?: string;
}

export interface MetaInsightsRow {
  dateStart: string | null;
  dateStop: string | null;
  campaignId: string | null;
  campaignName: string | null;
  impressions: number;
  reach: number;
  clicks: number;
  uniqueClicks: number;
  spendCents: number;
  cpcCents: number;
  cpmCents: number;
  ctr: number;
  frequency: number;
  currency: string | null;
  actions: MetaInsightAction[];
  actionValues: MetaInsightAction[];
}

export type MetaInsightsTotals = Omit<MetaInsightsRow, 'dateStart' | 'dateStop' | 'campaignId' | 'campaignName' | 'actionValues'>;

export interface MetaInsightsReport {
  campaignId: string;
  rows: MetaInsightsRow[];
  totals: MetaInsightsTotals;
  empty: boolean;
}

export interface MetaCreatedObject {
  id: string;
}

export interface MetaVideoUploadResult {
  id: string;
  title?: string;
}

export interface MetaVideoStatus {
  id: string;
  ready: boolean;
  failed: boolean;
  phase: MetaVideoPhase | null;
  errors: string[];
}

export interface GraphListResponse<T> {
  data?: T[];
  paging?: GraphPaging;
}

export type MetaEffectiveStatus =
  | 'ACTIVE'
  | 'PAUSED'
  | 'DELETED'
  | 'ARCHIVED'
  | 'PENDING_REVIEW'
  | 'DISAPPROVED'
  | 'PREAPPROVED'
  | 'PENDING_BILLING_INFO'
  | 'CAMPAIGN_PAUSED'
  | 'ADSET_PAUSED'
  | 'IN_PROCESS'
  | 'WITH_ISSUES';

export const META_ENTITY_READ_FIELDS = ['id', 'name', 'status', 'effective_status', 'issues_info'] as const;

export interface GraphIssueInfo {
  level?: string;
  error_code?: number | string;
  error_summary?: string;
  error_message?: string;
}

export interface GraphEntityStatusResponse {
  id?: string;
  name?: string;
  status?: MetaEntityStatus;
  effective_status?: MetaEffectiveStatus;
  issues_info?: GraphIssueInfo[];
}

export interface MetaEntityStatusReport {
  id: string;
  name: string | null;
  status: MetaEntityStatus | null;
  effectiveStatus: MetaEffectiveStatus | null;
  deliverable: boolean;
  blocked: boolean;
  issues: { code: string | null; summary: string | null; message: string | null; level: string | null }[];
}

export const META_ACCOUNT_READ_FIELDS = [
  'id',
  'account_id',
  'account_status',
  'disable_reason',
  'currency',
  'timezone_name',
  'spend_cap',
  'amount_spent',
  'balance',
  'funding_source_details',
  'business',
] as const;

export interface GraphAdAccountResponse {
  id?: string;
  account_id?: string;
  account_status?: number;
  disable_reason?: number;
  currency?: string;
  timezone_name?: string;
  spend_cap?: string;
  amount_spent?: string;
  balance?: string;
  funding_source_details?: { id?: string; type?: number | string; display_string?: string };
  business?: { id?: string; name?: string };
}

export interface MetaAccountReport {
  id: string;
  accountId: string | null;
  accountStatus: number | null;
  accountStatusLabel: string;
  disableReason: number | null;
  disableReasonLabel: string | null;
  currency: string | null;
  timezone: string | null;
  spendCapCents: number | null;
  amountSpentCents: number | null;
  balanceCents: number | null;
  hasFundingSource: boolean;
  fundingSource: string | null;
  businessId: string | null;
  usable: boolean;
  blockedBy: string | null;
}

export type MetaVideoPhase = 'ready' | 'processing' | 'error' | 'upload_failed' | 'complete' | 'in_progress' | string;

export interface GraphVideoPhase {
  status?: MetaVideoPhase;
  bytes_transferred?: number;
  errors?: { code?: number; message?: string }[];
}

export interface GraphVideoStatusResponse {
  id?: string;
  status?: {
    video_status?: MetaVideoPhase;
    uploading_phase?: GraphVideoPhase;
    processing_phase?: GraphVideoPhase;
    publishing_phase?: GraphVideoPhase & { publish_status?: string };
    errors?: { code?: number; message?: string }[];
  };
}

export interface MetaVideoStatusReport {
  id: string;
  ready: boolean;
  failed: boolean;
  phase: MetaVideoPhase | null;
  errors: string[];
}

export interface MetaInsightAction {
  actionType: string;
  value: number;
  oneDayView: number | null;
  sevenDayClick: number | null;
}

export interface GraphInsightAction {
  action_type?: string;
  value?: string;
  '1d_view'?: string;
  '7d_click'?: string;
}

export interface GraphInsightRow {
  campaign_id?: string;
  campaign_name?: string;
  adset_id?: string;
  adset_name?: string;
  ad_id?: string;
  ad_name?: string;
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
  actions?: GraphInsightAction[];
  action_values?: GraphInsightAction[];
}

export interface GraphPagingCursors {
  before?: string;
  after?: string;
}

export interface GraphPaging {
  cursors?: GraphPagingCursors;
  next?: string;
  previous?: string;
}

export interface MetaAppUsage {
  callCount: number | null;
  totalCputime: number | null;
  totalTime: number | null;
}

export interface MetaBusinessUseCaseUsage {
  businessId: string;
  type: string | null;
  callCount: number | null;
  totalCputime: number | null;
  totalTime: number | null;
  estimatedTimeToRegainAccessMinutes: number | null;
}

export interface MetaAdAccountUsage {
  utilizationPct: number | null;
  resetTimeDurationSeconds: number | null;
  accessTier: string | null;
}

export interface MetaRateLimitUsage {
  app: MetaAppUsage | null;
  adAccount: MetaAdAccountUsage | null;
  businessUseCase: MetaBusinessUseCaseUsage[];
  throttled: boolean;
  retryAfterMs: number | null;
}

export interface CampaignCreateRequest {
  name: string;
  objective: MetaObjective;
  status: MetaEntityStatus;
  special_ad_categories: MetaSpecialAdCategory[];
  buying_type: 'AUCTION';
  daily_budget?: string;
  lifetime_budget?: string;
  bid_strategy?: MetaBidStrategy;
  spend_cap?: string;
  start_time?: string;
  stop_time?: string;
}

export interface AdSetCreateRequest {
  name: string;
  campaign_id: string;
  status: MetaEntityStatus;
  optimization_goal: MetaOptimizationGoal;
  billing_event: MetaBillingEvent;
  bid_strategy?: MetaBidStrategy;
  bid_amount?: string;
  daily_budget?: string;
  lifetime_budget?: string;
  start_time?: string;
  end_time?: string;
  destination_type?: string;
  targeting: Record<string, unknown>;
  promoted_object?: { pixel_id?: string; custom_event_type?: string; page_id?: string; application_id?: string };
}

export interface AdCreativeCreateRequest {
  name: string;
  object_story_spec: Record<string, unknown>;
  url_tags?: string;
  degrees_of_freedom_spec: { creative_features_spec: { standard_enhancements: { enroll_status: 'OPT_IN' | 'OPT_OUT' } } };
}

export interface AdCreateRequest {
  name: string;
  adset_id: string;
  creative: { creative_id: string };
  status: MetaEntityStatus;
  tracking_specs?: { 'action.type': string[]; fb_pixel: string[] }[];
}

export interface AdVideoCreateRequest {
  name?: string;
  title?: string;
  file_url?: string;
}

export interface GraphCreatedResponse {
  id: string;
}

export interface GraphSuccessResponse {
  success?: boolean;
}
