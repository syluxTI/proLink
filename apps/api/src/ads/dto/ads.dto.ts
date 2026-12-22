import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { Transform } from 'class-transformer';
import {
  ADS_BIDDING_STRATEGIES,
  ADS_CHANNEL_TYPES,
  ADS_METRICS_GRANULARITY,
  type AdsBiddingStrategy,
  type AdsChannelType,
  type AdsMetricsGranularity,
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
