import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import {
  ADS_BIDDING_STRATEGIES,
  ADS_CHANNEL_TYPES,
  ADS_METRICS_GRANULARITY,
  ADS_PMAX_BIDDING_STRATEGIES,
  PMAX_IMAGE_LIMITS,
  PMAX_TEXT_LIMITS,
  type AdsBiddingStrategy,
  type AdsChannelType,
  type AdsMetricsGranularity,
  type AdsPmaxBiddingStrategy,
} from '../google-ads.types.js';

export const ADS_DATE = /^\d{4}-\d{2}-\d{2}$/;
const CAMPAIGN_ID = /^\d{1,19}$/;
const CUSTOMER_ID = /^\d{10}$/;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const digits = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.replace(/\D/g, '') : value);

export class AdsAccountScopeDto {
  @IsOptional()
  @Transform(digits)
  @Matches(CUSTOMER_ID, { message: 'customerId must be the 10 digit Google Ads account id' })
  customerId?: string;
}

export class CreateAdsCampaignDto extends AdsAccountScopeDto {
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsInt()
  @Min(100)
  @Max(100_000_00)
  dailyBudgetCents!: number;

  @IsOptional()
  @IsIn(ADS_CHANNEL_TYPES, { message: 'advertisingChannelType is not supported' })
  advertisingChannelType?: AdsChannelType;

  @IsOptional()
  @IsIn(ADS_BIDDING_STRATEGIES, { message: 'biddingStrategy is not supported' })
  biddingStrategy?: AdsBiddingStrategy;

  @IsOptional()
  @Matches(ADS_DATE, { message: 'startDate must be YYYY-MM-DD' })
  startDate?: string;

  @IsOptional()
  @Matches(ADS_DATE, { message: 'endDate must be YYYY-MM-DD' })
  endDate?: string;

  @IsOptional()
  @IsBoolean()
  startPaused?: boolean;

  @IsOptional()
  @IsBoolean()
  targetSearchNetwork?: boolean;

  @IsOptional()
  @IsBoolean()
  targetContentNetwork?: boolean;
}

export class PerformanceMaxImagesDto {
  @IsArray()
  @ArrayMinSize(PMAX_IMAGE_LIMITS.marketingMin)
  @ArrayMaxSize(PMAX_IMAGE_LIMITS.marketingMax)
  @IsString({ each: true })
  marketing!: string[];

  @IsArray()
  @ArrayMinSize(PMAX_IMAGE_LIMITS.squareMarketingMin)
  @ArrayMaxSize(PMAX_IMAGE_LIMITS.squareMarketingMax)
  @IsString({ each: true })
  squareMarketing!: string[];

  @IsArray()
  @ArrayMinSize(PMAX_IMAGE_LIMITS.logoMin)
  @ArrayMaxSize(PMAX_IMAGE_LIMITS.logoMax)
  @IsString({ each: true })
  logo!: string[];
}

export class CreatePerformanceMaxCampaignDto extends AdsAccountScopeDto {
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsInt()
  @Min(100)
  @Max(100_000_00)
  dailyBudgetCents!: number;

  @Transform(trim)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true }, { message: 'finalUrl must be an absolute http or https url' })
  finalUrl!: string;

  @IsOptional()
  @IsIn(ADS_PMAX_BIDDING_STRATEGIES, { message: 'biddingStrategy must be MAXIMIZE_CONVERSIONS or MAXIMIZE_CONVERSION_VALUE' })
  biddingStrategy?: AdsPmaxBiddingStrategy;

  @IsArray()
  @ArrayMinSize(PMAX_TEXT_LIMITS.headlinesMin)
  @ArrayMaxSize(PMAX_TEXT_LIMITS.headlinesMax)
  @IsString({ each: true })
  @MaxLength(PMAX_TEXT_LIMITS.headlineMaxLength, { each: true })
  headlines!: string[];

  @IsArray()
  @ArrayMinSize(PMAX_TEXT_LIMITS.longHeadlinesMin)
  @ArrayMaxSize(PMAX_TEXT_LIMITS.longHeadlinesMax)
  @IsString({ each: true })
  @MaxLength(PMAX_TEXT_LIMITS.longHeadlineMaxLength, { each: true })
  longHeadlines!: string[];

  @IsArray()
  @ArrayMinSize(PMAX_TEXT_LIMITS.descriptionsMin)
  @ArrayMaxSize(PMAX_TEXT_LIMITS.descriptionsMax)
  @IsString({ each: true })
  @MaxLength(PMAX_TEXT_LIMITS.descriptionMaxLength, { each: true })
  descriptions!: string[];

  @Transform(trim)
  @IsString()
  @MaxLength(PMAX_TEXT_LIMITS.businessNameMaxLength)
  businessName!: string;

  @ValidateNested()
  @Type(() => PerformanceMaxImagesDto)
  images!: PerformanceMaxImagesDto;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(25)
  @IsString({ each: true })
  searchThemes?: string[];

  @IsOptional()
  @Transform(digits)
  @Matches(CAMPAIGN_ID, { message: 'conversionActionId must be numeric' })
  conversionActionId?: string;

  @IsOptional()
  @Matches(ADS_DATE, { message: 'startDate must be YYYY-MM-DD' })
  startDate?: string;

  @IsOptional()
  @Matches(ADS_DATE, { message: 'endDate must be YYYY-MM-DD' })
  endDate?: string;

  @IsOptional()
  @IsBoolean()
  startPaused?: boolean;
}

export class UploadImageAssetDto {
  @IsString()
  bytes!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(255)
  name!: string;
}

export class AdsCampaignMetricsDto extends AdsAccountScopeDto {
  @Matches(ADS_DATE, { message: 'startDate must be YYYY-MM-DD' })
  startDate!: string;

  @Matches(ADS_DATE, { message: 'endDate must be YYYY-MM-DD' })
  endDate!: string;

  @IsOptional()
  @Transform(digits)
  @Matches(CAMPAIGN_ID, { message: 'campaignId must be numeric' })
  campaignId?: string;

  @IsOptional()
  @IsIn(ADS_METRICS_GRANULARITY, { message: 'granularity must be TOTAL or DAILY' })
  granularity?: AdsMetricsGranularity;
}
