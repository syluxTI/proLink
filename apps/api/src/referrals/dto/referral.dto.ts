import { IsString, Length, Matches } from 'class-validator';

export class TrackReferralDto {
  @IsString()
  @Length(4, 32)
  @Matches(/^[A-Za-z0-9]+$/, { message: 'code must be alphanumeric' })
  code!: string;
}
