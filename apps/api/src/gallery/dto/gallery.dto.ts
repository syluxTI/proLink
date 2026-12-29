import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import type { GenerationStatus, MediaKind, MediaSource } from '../../generated/prisma/enums.js';
import type { GalleryUsage } from '../gallery.usage.js';

export class GalleryQueryDto {
  @ApiPropertyOptional({ enum: ['IMAGE', 'VIDEO'] })
  @IsOptional()
  @IsIn(['IMAGE', 'VIDEO'])
  kind?: MediaKind;

  @ApiPropertyOptional({ description: 'Id do último item da página anterior' })
  @IsOptional()
  @IsUUID()
  cursor?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 60, default: 24 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  limit?: number;
}

export class TrailerQueryDto {
  @ApiPropertyOptional({ description: 'Id do último item da página anterior' })
  @IsOptional()
  @IsUUID()
  cursor?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 60, default: 24 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  limit?: number;
}

export interface GalleryItemDto {
  id: string;
  kind: MediaKind;
  source: MediaSource;
  mimeType: string;
  bytes: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  originalName: string | null;
  createdAt: string;
  thumbnailUrl: string | null;
  hasThumbnail: boolean;
  generationId: string | null;
  generationStatus: GenerationStatus | null;
  usedIn: GalleryUsage[];
}

export interface GalleryPageDto {
  items: GalleryItemDto[];
  nextCursor: string | null;
}

export interface GalleryDetailDto extends GalleryItemDto {
  generationError: string | null;
  generationPrompt: string | null;
}

export interface GallerySignedDownloadDto {
  mode: 'url';
  url: string;
  expiresInSeconds: number;
  fileName: string;
}

export interface GalleryRemovedDto {
  id: string;
  deletedAt: string;
  unlinked: GalleryUsage[];
}
