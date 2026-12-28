import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

export const PULSE_MAX_SECONDS = 60;

function trimmed({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class PulseDto {
  @IsInt({ message: 'seconds must be an integer' })
  @Min(1)
  @Max(PULSE_MAX_SECONDS)
  seconds!: number;
}

export class PageVisitDto {
  @IsIn(['LANDING', 'PROFILE'], { message: 'scope must be LANDING or PROFILE' })
  scope!: 'LANDING' | 'PROFILE';

  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @Matches(/^[a-z0-9._-]{1,40}$/i, { message: 'username is not valid' })
  username?: string;

  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(255)
  path?: string;

  @IsOptional()
  @Transform(trimmed)
  @IsString()
  @MaxLength(1024)
  referrer?: string;
}
