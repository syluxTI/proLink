import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEnum, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateNested } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { CoverType, Platform, TileSize } from '../../generated/prisma/enums.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToNull = ({ value }: { value: unknown }) => (typeof value === 'string' && value.trim() === '' ? null : trim({ value }));

export class CreateLinkDto {
  @IsEnum(Platform)
  platform!: Platform;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  label?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(254)
  handle?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2048)
  url?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsEnum(TileSize)
  tileSize?: TileSize;

  @IsOptional()
  @Transform(emptyToNull)
  @Matches(/^(https:\/\/[^\s]{4,2040}|\/api\/uploads\/(?:avatar|background|cover)-[0-9a-f-]{36}\.(?:webp|mp4|webm))$/, { message: 'media must be an https URL or an uploaded file' })
  coverUrl?: string | null;

  @IsOptional()
  @IsEnum(CoverType)
  coverType?: CoverType;

  @IsOptional()
  @IsBoolean()
  coverMuted?: boolean;
}

export class UpdateLinkDto {
  @IsOptional()
  @IsEnum(Platform)
  platform?: Platform;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  label?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(254)
  handle?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2048)
  url?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsEnum(TileSize)
  tileSize?: TileSize;

  @IsOptional()
  @Transform(emptyToNull)
  @Matches(/^(https:\/\/[^\s]{4,2040}|\/api\/uploads\/(?:avatar|background|cover)-[0-9a-f-]{36}\.(?:webp|mp4|webm))$/, { message: 'media must be an https URL or an uploaded file' })
  coverUrl?: string | null;

  @IsOptional()
  @IsEnum(CoverType)
  coverType?: CoverType;

  @IsOptional()
  @IsBoolean()
  coverMuted?: boolean;
}

export class LayoutItemDto {
  @IsUUID('4')
  id!: string;

  @IsEnum(TileSize)
  tileSize!: TileSize;
}

export class LayoutDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => LayoutItemDto)
  items!: LayoutItemDto[];
}

export class TrailerRequestDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(800)
  notes?: string;

  @IsOptional()
  @IsIn(['standard', 'hype'])
  mode?: 'standard' | 'hype';
}

export class ReorderLinksDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  ids!: string[];
}
