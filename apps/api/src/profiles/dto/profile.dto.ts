import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEnum, IsIn, IsNumber, IsOptional, IsString, Length, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { Theme } from '../../generated/prisma/enums.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToNull = ({ value }: { value: unknown }) => (typeof value === 'string' && value.trim() === '' ? null : trim({ value }));

export const BACKGROUND_STYLES = ['AURORA', 'GRADIENT', 'SOLID', 'IMAGE'] as const;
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
}
