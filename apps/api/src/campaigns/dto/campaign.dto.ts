import { ArrayMaxSize, IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { AdChannel, AdObjective } from '../../generated/prisma/enums.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToNull = ({ value }: { value: unknown }) => (typeof value === 'string' && value.trim() === '' ? null : trim({ value }));

export const INTEREST_KEYS = [
  'business',
  'technology',
  'fashion',
  'fitness',
  'travel',
  'food',
  'music',
  'education',
  'beauty',
  'gaming',
] as const;

export class CampaignChannelDto {
  @IsEnum(AdChannel)
  channel!: AdChannel;

  @IsBoolean()
  active!: boolean;

  @IsEnum(AdObjective)
  objective!: AdObjective;

  @IsArray()
  @ArrayMaxSize(10)
  @IsIn(INTEREST_KEYS, { each: true, message: 'interests must come from the published list' })
  interests!: string[];

  @IsBoolean()
  utm!: boolean;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(60)
  utmCampaign?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @Matches(/^G-[A-Z0-9]{6,12}$/i, { message: 'ga4Id must look like G-XXXXXXXXXX' })
  ga4Id?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @Matches(/^AW-\d{6,12}$/i, { message: 'googleAdsId must look like AW-000000000' })
  googleAdsId?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @Matches(/^\d{13,17}$/, { message: 'metaPixelId must be the numeric pixel id' })
  metaPixelId?: string | null;
}

export class SaveCampaignDto {
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(40)
  videoLinkId?: string | null;

  @IsInt()
  @Min(0)
  @Max(10_000_00)
  budgetCents!: number;

  @IsArray()
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => CampaignChannelDto)
  channels!: CampaignChannelDto[];
}
