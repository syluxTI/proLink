import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import {
  META_BID_STRATEGIES,
  META_BILLING_EVENTS,
  META_CALL_TO_ACTIONS,
  META_OBJECTIVES,
  META_OPTIMIZATION_GOALS,
  META_PUBLISHER_PLATFORMS,
  META_SPECIAL_AD_CATEGORIES,
  type MetaBidStrategy,
  type MetaBillingEvent,
  type MetaCallToAction,
  type MetaObjective,
  type MetaOptimizationGoal,
  type MetaPublisherPlatform,
  type MetaSpecialAdCategory,
} from '../meta.types.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToNull = ({ value }: { value: unknown }) => (typeof value === 'string' && value.trim() === '' ? null : trim({ value }));

const MAX_BUDGET_CENTS = 1_000_000_00;
const META_ID = /^\d{8,25}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const META_ENTITY_STATUSES = ['ACTIVE', 'PAUSED'] as const;

export class MetaTargetingDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @Matches(/^[A-Z]{2}$/, { each: true, message: 'countries must be ISO 3166-1 alpha-2 codes' })
  countries?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  regionKeys?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  cityKeys?: string[];

  @IsOptional()
  @IsInt()
  @Min(13)
  @Max(65)
  ageMin?: number;

  @IsOptional()
  @IsInt()
  @Min(13)
  @Max(65)
  ageMax?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2)
  @IsIn([1, 2], { each: true, message: 'genders must be 1 (male) or 2 (female)' })
  genders?: number[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @Matches(/^\d{6,25}$/, { each: true, message: 'interestIds must be numeric Meta interest ids' })
  interestIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @Matches(/^\d{6,25}$/, { each: true, message: 'excludedInterestIds must be numeric Meta interest ids' })
  excludedInterestIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsInt({ each: true })
  localeIds?: number[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsIn(META_PUBLISHER_PLATFORMS, { each: true })
  publisherPlatforms?: MetaPublisherPlatform[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  facebookPositions?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  instagramPositions?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsIn(['mobile', 'desktop'], { each: true })
  devicePlatforms?: string[];
}

export class CreateMetaCampaignDto {
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  name!: string;

  @IsIn(META_OBJECTIVES, { message: `objective must be one of ${META_OBJECTIVES.join(', ')}` })
  objective!: MetaObjective;

  @IsOptional()
  @IsIn(META_ENTITY_STATUSES)
  status?: (typeof META_ENTITY_STATUSES)[number];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @IsIn(META_SPECIAL_AD_CATEGORIES, { each: true })
  specialAdCategories?: MetaSpecialAdCategory[];

  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(MAX_BUDGET_CENTS)
  dailyBudgetCents?: number;

  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(MAX_BUDGET_CENTS)
  lifetimeBudgetCents?: number;

  @IsOptional()
  @IsIn(META_BID_STRATEGIES)
  bidStrategy?: MetaBidStrategy;

  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(MAX_BUDGET_CENTS)
  spendCapCents?: number;

  @IsOptional()
  @IsISO8601()
  startTime?: string;

  @IsOptional()
  @IsISO8601()
  stopTime?: string;
}

export class CreateMetaAdSetDto {
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  name!: string;

  @Matches(META_ID, { message: 'campaignId must be the numeric Meta campaign id' })
  campaignId!: string;

  @IsIn(META_OPTIMIZATION_GOALS)
  optimizationGoal!: MetaOptimizationGoal;

  @IsIn(META_BILLING_EVENTS)
  billingEvent!: MetaBillingEvent;

  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(MAX_BUDGET_CENTS)
  dailyBudgetCents?: number;

  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(MAX_BUDGET_CENTS)
  lifetimeBudgetCents?: number;

  @IsOptional()
  @IsIn(META_BID_STRATEGIES)
  bidStrategy?: MetaBidStrategy;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_BUDGET_CENTS)
  bidAmountCents?: number;

  @IsOptional()
  @IsISO8601()
  startTime?: string;

  @IsOptional()
  @IsISO8601()
  endTime?: string;

  @IsOptional()
  @IsIn(META_ENTITY_STATUSES)
  status?: (typeof META_ENTITY_STATUSES)[number];

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(40)
  destinationType?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => MetaTargetingDto)
  targeting?: MetaTargetingDto;

  @IsOptional()
  @Matches(META_ID, { message: 'promotedPixelId must be the numeric pixel id' })
  promotedPixelId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  promotedCustomEventType?: string;

  @IsOptional()
  @Matches(META_ID, { message: 'promotedPageId must be the numeric page id' })
  promotedPageId?: string;
}

export class CreateMetaVideoCreativeDto {
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  name!: string;

  @Matches(META_ID, { message: 'videoId must be the numeric ad video id' })
  videoId!: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2200)
  message!: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(255)
  title?: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(255)
  linkDescription?: string;

  @IsUrl({ protocols: ['https'], require_protocol: true }, { message: 'link must be an https URL' })
  link!: string;

  @IsOptional()
  @IsIn(META_CALL_TO_ACTIONS)
  callToAction?: MetaCallToAction;

  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  thumbnailUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  thumbnailHash?: string;

  @IsOptional()
  @Matches(META_ID, { message: 'pageId must be the numeric page id' })
  pageId?: string;

  @IsOptional()
  @Matches(META_ID, { message: 'instagramUserId must be the numeric instagram user id' })
  instagramUserId?: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(500)
  urlTags?: string;
}

export class CreateMetaAdDto {
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  name!: string;

  @Matches(META_ID, { message: 'adSetId must be the numeric ad set id' })
  adSetId!: string;

  @Matches(META_ID, { message: 'creativeId must be the numeric creative id' })
  creativeId!: string;

  @IsOptional()
  @IsIn(META_ENTITY_STATUSES)
  status?: (typeof META_ENTITY_STATUSES)[number];

  @IsOptional()
  @Matches(META_ID, { message: 'trackingPixelId must be the numeric pixel id' })
  trackingPixelId?: string;
}

export class UploadMetaVideoDto {
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true }, { message: 'fileUrl must be an https URL' })
  fileUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  filePath?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  fileName?: string;

  @IsOptional()
  @IsIn(['video/mp4', 'video/webm', 'video/quicktime'])
  contentType?: string;
}

export class MetaInsightsQueryDto {
  @IsOptional()
  @Matches(ISO_DATE, { message: 'since must be YYYY-MM-DD' })
  since?: string;

  @IsOptional()
  @Matches(ISO_DATE, { message: 'until must be YYYY-MM-DD' })
  until?: string;

  @IsOptional()
  @IsIn(['today', 'yesterday', 'last_7d', 'last_14d', 'last_30d', 'last_90d', 'this_month', 'last_month', 'maximum'])
  datePreset?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  timeIncrement?: number;

  @IsOptional()
  @IsBoolean()
  totalsOnly?: boolean;
}
