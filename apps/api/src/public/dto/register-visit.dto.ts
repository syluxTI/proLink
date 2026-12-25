import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { GCLID_MAX_LENGTH } from '../gclid.js';

export class RegisterVisitDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'gclid must be a string' })
  @MaxLength(GCLID_MAX_LENGTH, { message: `gclid must be at most ${GCLID_MAX_LENGTH} characters` })
  @Matches(/^\S+$/, { message: 'gclid must not contain spaces' })
  gclid?: string;
}
