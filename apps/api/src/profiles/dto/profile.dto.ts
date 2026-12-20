import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEnum, IsIn, IsNumber, IsOptional, IsString, Length, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { Platform, Theme } from '../../generated/prisma/enums.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToNull = ({ value }: { value: unknown }) => (typeof value === 'string' && value.trim() === '' ? null : trim({ value }));

export const BACKGROUND_STYLES = [
  'SOLID',
  'GRADIENT',
  'MESH',
  'AURORA',
  'DUOTONE',
  'BAUHAUS',
  'MEMPHIS',
  'GRID',
  'WAVES',
  'OPART',
  'LOWPOLY',
  'ISOMETRIC',
  'GLASS',
  'CLAY',
  'CYBERPUNK',
  'KRAFT',
  'GRAIN',
  'HALFTONE',
  'GRUNGE',
  'BOKEH',
  'IMAGE',
] as const;
export type BackgroundStyle = (typeof BACKGROUND_STYLES)[number];

export class BackgroundDto {
  @IsIn(BACKGROUND_STYLES)
  style!: BackgroundStyle;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(3)
  @Matches(/^#[0-9a-fA-F]{6}$/, { each: true, message: 'colors must be hex colors like #0066FF' })
  colors!: string[];

  @IsOptional()
  @Transform(emptyToNull)
  @Matches(/^(https:\/\/[^\s]{4,2040}|\/api\/uploads\/(?:avatar|background|cover)-[0-9a-f-]{36}\.webp)$/, { message: 'image must be an https URL or an uploaded file' })
  imageUrl?: string | null;

  @IsNumber()
  @Min(0)
  @Max(0.9)
  overlay!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(360)
  angle?: number;
}

export const ICON_SHAPES = ['ROUND', 'SQUIRCLE', 'SQUARE'] as const;
export type IconShape = (typeof ICON_SHAPES)[number];

export const SLOT_SOURCES = ['AI', 'VIDEO', 'IMAGE'] as const;
export type SlotSource = (typeof SLOT_SOURCES)[number];

const MEDIA_URL = /^(https:\/\/[^\s]{4,2040}|\/api\/uploads\/(?:avatar|background|cover)-[0-9a-f-]{36}\.webp)$/;

export class HeroPhotoDto {
  @IsOptional()
  @Transform(emptyToNull)
  @Matches(MEDIA_URL, { message: 'image must be an https URL or an uploaded file' })
  imageUrl?: string | null;

  @IsNumber()
  @Min(0.6)
  @Max(1.8)
  scale!: number;

  @IsNumber()
  @Min(-50)
  @Max(50)
  offsetX!: number;

  @IsNumber()
  @Min(-50)
  @Max(50)
  offsetY!: number;

  @IsNumber()
  @Min(0)
  @Max(1)
  shadow!: number;
}

export class TitleStyleDto {
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  text!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(40)
  preset!: string;

  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'color must be a hex color like #FFFFFF' })
  color!: string;

  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'accent must be a hex color like #0066FF' })
  accent!: string;
}

export class SocialIconDto {
  @IsEnum(Platform)
  platform!: Platform;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(300)
  url?: string | null;
}

export class IconStyleDto {
  @Matches(/^(#[0-9a-fA-F]{6}|rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(,\s*[\d.]+\s*)?\))$/, {
    message: 'background must be a hex or rgba color',
  })
  background!: string;

  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'fill must be a hex color like #FFFFFF' })
  fill!: string;

  @IsIn(ICON_SHAPES)
  shape!: IconShape;

  @IsBoolean()
  outline!: boolean;

  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => SocialIconDto)
  items!: SocialIconDto[];
}

export class MediaSlotDto {
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  id!: string;

  @IsOptional()
  @IsEnum(Platform)
  platform?: Platform | null;

  @IsIn(SLOT_SOURCES)
  source!: SlotSource;

  @IsOptional()
  @Transform(emptyToNull)
  @Matches(MEDIA_URL, { message: 'media must be an https URL or an uploaded file' })
  mediaUrl?: string | null;
}

export class LayoutDto {
  @ValidateNested()
  @Type(() => HeroPhotoDto)
  hero!: HeroPhotoDto;

  @ValidateNested()
  @Type(() => TitleStyleDto)
  title!: TitleStyleDto;

  @ValidateNested()
  @Type(() => IconStyleDto)
  icons!: IconStyleDto;

  @IsArray()
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => MediaSlotDto)
  slots!: MediaSlotDto[];
}

export class CreateProfileDto {
  @Transform(trim)
  @IsString()
  @Length(3, 30)
  username!: string;

  @Transform(trim)
  @IsString()
  @Length(1, 60)
  displayName!: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(90)
  headline?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(280)
  bio?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @Matches(/^(https:\/\/[^\s]{4,2040}|\/api\/uploads\/(?:avatar|background|cover)-[0-9a-f-]{36}\.webp)$/, { message: 'image must be an https URL or an uploaded file' })
  avatarUrl?: string | null;

  @IsOptional()
  @IsEnum(Theme)
  theme?: Theme;

  @IsOptional()
  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'accentColor must be a hex color like #0066FF' })
  accentColor?: string;

  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(600)
  tasteNotes?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => BackgroundDto)
  background?: BackgroundDto | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => LayoutDto)
  layout?: LayoutDto | null;
}

export class UpdateProfileDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(3, 30)
  username?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 60)
  displayName?: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(90)
  headline?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(280)
  bio?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @Matches(/^(https:\/\/[^\s]{4,2040}|\/api\/uploads\/(?:avatar|background|cover)-[0-9a-f-]{36}\.webp)$/, { message: 'image must be an https URL or an uploaded file' })
  avatarUrl?: string | null;

  @IsOptional()
  @IsEnum(Theme)
  theme?: Theme;

  @IsOptional()
  @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'accentColor must be a hex color like #0066FF' })
  accentColor?: string;

  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(600)
  tasteNotes?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => BackgroundDto)
  background?: BackgroundDto | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => LayoutDto)
  layout?: LayoutDto | null;
}
