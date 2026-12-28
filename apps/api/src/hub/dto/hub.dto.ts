import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Platform } from '../../generated/prisma/client.js';

function trimmed({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function compact({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.replace(/\s+/g, '') : value;
}

export class HubLoginDto {
  @Transform(trimmed)
  @IsString()
  @MinLength(3)
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(256)
  password!: string;
}

export class HubMfaVerifyDto {
  @IsString()
  @MinLength(16)
  @MaxLength(128)
  challenge!: string;

  @Transform(compact)
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Informe os 6 dígitos do código' })
  code!: string;
}

export class PageQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 25;
}

export class SearchQueryDto extends PageQueryDto {
  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(120)
  q?: string;
}

export class ProfilesQueryDto extends SearchQueryDto {
  @IsOptional()
  @IsIn(['published', 'unpublished'])
  status?: 'published' | 'unpublished';
}

export class LinksQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(['clicks', 'position', 'platform', 'updatedAt', 'username'])
  sort: 'clicks' | 'position' | 'platform' | 'updatedAt' | 'username' = 'clicks';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  direction: 'asc' | 'desc' = 'desc';

  @IsOptional()
  @IsIn(Object.values(Platform))
  platform?: Platform;

  @IsOptional()
  @IsIn(['true', 'false'])
  active?: 'true' | 'false';
}

export class UsersQueryDto extends SearchQueryDto {
  @IsOptional()
  @IsIn(['active', 'suspended', 'deleted'])
  state?: 'active' | 'suspended' | 'deleted';

  @IsOptional()
  @IsIn(['createdAt', 'lastSeenAt', 'totalSeconds', 'clicks', 'views'])
  sort: 'createdAt' | 'lastSeenAt' | 'totalSeconds' | 'clicks' | 'views' = 'createdAt';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  direction: 'asc' | 'desc' = 'desc';
}

export class AnalyticsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days: number = 30;
}

export class SuspendUserDto {
  @Transform(trimmed)
  @IsString()
  @MinLength(5, { message: 'Informe o motivo com pelo menos 5 caracteres' })
  @MaxLength(500)
  reason!: string;
}
