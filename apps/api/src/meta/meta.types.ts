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

export interface MetaTargetingInput {
  countries?: string[];
  regionKeys?: string[];
  cityKeys?: string[];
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
}

export interface MetaInsightsReport {
  campaignId: string;
  rows: MetaInsightsRow[];
  totals: Omit<MetaInsightsRow, 'dateStart' | 'dateStop' | 'campaignId' | 'campaignName'>;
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
  phase: string | null;
  errors: string[];
}

export interface GraphListResponse<T> {
  data?: T[];
  paging?: { cursors?: { before?: string; after?: string }; next?: string; previous?: string };
}
