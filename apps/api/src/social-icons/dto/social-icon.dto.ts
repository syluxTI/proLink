import { ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { Platform } from '../../generated/prisma/enums.js';
import { MAX_ICON_URL_LENGTH, SOCIAL_ICON_URL_MESSAGE, SOCIAL_ICON_URL_PATTERN } from '../social-icon-url.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateSocialIconDto {
  @IsEnum(Platform)
  platform!: Platform;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_ICON_URL_LENGTH)
  @Matches(SOCIAL_ICON_URL_PATTERN, { message: SOCIAL_ICON_URL_MESSAGE })
  url!: string;
}

export class UpdateSocialIconDto {
  @IsOptional()
  @IsEnum(Platform)
  platform?: Platform;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_ICON_URL_LENGTH)
  @Matches(SOCIAL_ICON_URL_PATTERN, { message: SOCIAL_ICON_URL_MESSAGE })
  url?: string;
}

export class ReorderSocialIconsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsUUID('4', { each: true })
  ids!: string[];
}
