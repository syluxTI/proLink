import { IsEnum, IsOptional, IsString, IsUUID, IsUrl, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { MediaKind, Platform } from '../../generated/prisma/enums.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const BRIEF_MAX = 400;
export const CONTENT_MAX = 8000;
export const IDEMPOTENCY_KEY_MAX = 128;

export class CreateGenerationDto {
  @IsEnum(MediaKind)
  kind: MediaKind;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(8)
  @MaxLength(IDEMPOTENCY_KEY_MAX)
  idempotencyKey?: string;

  @IsOptional()
  @IsUUID()
  insightId?: string;

  @IsOptional()
  @IsUUID()
  linkId?: string;

  @IsOptional()
  @IsEnum(Platform)
  platform?: Platform;

  @IsOptional()
  @Transform(trim)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(2048)
  url?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(CONTENT_MAX)
  content?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(BRIEF_MAX)
  brief?: string;
}

export class AnalyzeProfileDto {
  @IsOptional()
  @IsEnum(Platform)
  platform?: Platform;

  @IsOptional()
  @Transform(trim)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(2048)
  url?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(CONTENT_MAX)
  content?: string;
}
