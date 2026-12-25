import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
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
import { AdChannel, AdObjective } from '../../generated/prisma/enums.js';
import { AD_AUTHORIZATION_VERSIONS } from '../authorization.js';
import { DESCRIPTIONS_MIN, HEADLINES_MIN, LONG_HEADLINES_MIN } from '../launch-readiness.js';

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

export const AD_LANGUAGE_KEYS = ['pt', 'en', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'he'] as const;

export const AGE_MIN = 18;

export const AGE_MAX = 65;

export const RADIUS_MIN_KM = 1;

export const RADIUS_MAX_KM = 500;

export const AD_COPY_MAX = 600;

export const BUSINESS_NAME_MAX = 25;

export const FINAL_URL_MAX = 2048;

export const SEARCH_THEMES_MAX = 25;

export const SEARCH_THEME_MAX = 80;

export const HEADLINE_MAX = 30;

export const LONG_HEADLINE_MAX = 90;

export const DESCRIPTION_MAX = 90;

export const HEADLINES_MAX = 15;

export const LONG_HEADLINES_MAX = 5;

export const DESCRIPTIONS_MAX = 5;

export class GeneratedCopyDto {
  @IsArray()
  @ArrayMinSize(HEADLINES_MIN, { message: `Envie pelo menos ${HEADLINES_MIN} títulos curtos.` })
  @ArrayMaxSize(HEADLINES_MAX)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(HEADLINE_MAX, { each: true, message: `Cada título curto aceita no máximo ${HEADLINE_MAX} caracteres.` })
  headlines!: string[];

  @IsArray()
  @ArrayMinSize(LONG_HEADLINES_MIN, { message: `Envie pelo menos ${LONG_HEADLINES_MIN} título longo.` })
  @ArrayMaxSize(LONG_HEADLINES_MAX)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(LONG_HEADLINE_MAX, { each: true, message: `Cada título longo aceita no máximo ${LONG_HEADLINE_MAX} caracteres.` })
  longHeadlines!: string[];

  @IsArray()
  @ArrayMinSize(DESCRIPTIONS_MIN, { message: `Envie pelo menos ${DESCRIPTIONS_MIN} descrições.` })
  @ArrayMaxSize(DESCRIPTIONS_MAX)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(DESCRIPTION_MAX, { each: true, message: `Cada descrição aceita no máximo ${DESCRIPTION_MAX} caracteres.` })
  descriptions!: string[];

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(BUSINESS_NAME_MAX, { message: `O nome do negócio aceita no máximo ${BUSINESS_NAME_MAX} caracteres.` })
  businessName!: string;
}

export class ImageAssetsDto {
  @Transform(trim)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true }, { message: 'marketing precisa ser uma URL http ou https válida.' })
  @MaxLength(FINAL_URL_MAX)
  marketing!: string;

  @Transform(trim)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true }, { message: 'square precisa ser uma URL http ou https válida.' })
  @MaxLength(FINAL_URL_MAX)
  square!: string;

  @Transform(trim)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true }, { message: 'logo precisa ser uma URL http ou https válida.' })
  @MaxLength(FINAL_URL_MAX)
  logo!: string;
}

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

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(80)
  city?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(80)
  region?: string | null;

  @IsOptional()
  @IsInt()
  @Min(RADIUS_MIN_KM)
  @Max(RADIUS_MAX_KM)
  radiusKm?: number | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsIn(AD_LANGUAGE_KEYS, { message: 'language must come from the published list' })
  language?: string | null;

  @IsOptional()
  @IsInt()
  @Min(AGE_MIN)
  @Max(AGE_MAX)
  ageMin?: number | null;

  @IsOptional()
  @IsInt()
  @Min(AGE_MIN)
  @Max(AGE_MAX)
  ageMax?: number | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsISO8601({}, { message: 'startsAt must be an ISO date' })
  startsAt?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsISO8601({}, { message: 'endsAt must be an ISO date' })
  endsAt?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(64)
  @Matches(/^[A-Za-z]+\/[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)?$/, { message: 'timezone must be an IANA name such as America/Sao_Paulo' })
  timezone?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(AD_COPY_MAX)
  adCopy?: string | null;

  @IsBoolean()
  aiCopyAllowed!: boolean;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(BUSINESS_NAME_MAX, { message: `O nome do negócio aceita no máximo ${BUSINESS_NAME_MAX} caracteres.` })
  businessName?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @MaxLength(FINAL_URL_MAX)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true }, { message: 'finalUrl precisa ser uma URL http ou https válida.' })
  finalUrl?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(SEARCH_THEMES_MAX, { message: `Envie no máximo ${SEARCH_THEMES_MAX} temas de busca.` })
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(SEARCH_THEME_MAX, { each: true, message: `Cada tema de busca aceita no máximo ${SEARCH_THEME_MAX} caracteres.` })
  searchThemes?: string[];

  @IsOptional()
  @ValidateNested()
  @Type(() => GeneratedCopyDto)
  generatedCopy?: GeneratedCopyDto | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => ImageAssetsDto)
  imageAssets?: ImageAssetsDto | null;

  @IsArray()
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => CampaignChannelDto)
  channels!: CampaignChannelDto[];
}

export class AuthorizeCampaignDto {
  @IsBoolean()
  accepted!: boolean;

  @IsOptional()
  @IsBoolean()
  serving?: boolean;

  @IsOptional()
  @IsBoolean()
  imageRights?: boolean;

  @IsOptional()
  @IsBoolean()
  spend?: boolean;

  @Transform(trim)
  @IsIn(AD_AUTHORIZATION_VERSIONS, { message: 'Essa autorização está desatualizada. Recarregue a página e leia o texto novo.' })
  version!: string;
}

export class RejectCampaignDto {
  @Transform(trim)
  @IsString()
  @MinLength(5, { message: 'Escreva o motivo da reprovação para o anunciante.' })
  @MaxLength(500)
  reason!: string;
}
