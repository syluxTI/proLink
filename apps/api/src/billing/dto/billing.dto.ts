import { IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';
import { Transform } from 'class-transformer';

const PAID_PLANS = ['MONTHLY', 'ANNUAL'] as const;

export const GA_CLIENT_ID_PATTERN = /^\d{1,20}\.\d{1,20}$/;

export class CheckoutDto {
  @IsIn(PAID_PLANS)
  plan!: (typeof PAID_PLANS)[number];

  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : value))
  @Length(5, 80)
  @Matches(/^[\p{L}][\p{L}'`´^~.\- ]+[\p{L}.]$/u, { message: 'payerName must be the full name on the bank account' })
  payerName!: string;

  @IsOptional()
  @IsString()
  @Matches(GA_CLIENT_ID_PATTERN, { message: 'gaClientId must look like 123456789.1234567890' })
  gaClientId?: string;
}

export class CreditCheckoutDto {
  @IsString()
  @Matches(/^credit-\d{3,8}$/, { message: 'packId is invalid' })
  packId!: string;

  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : value))
  @Length(5, 80)
  @Matches(/^[\p{L}][\p{L}'`´^~.\- ]+[\p{L}.]$/u, { message: 'payerName must be the full name on the bank account' })
  payerName!: string;

  @IsOptional()
  @IsString()
  @Matches(GA_CLIENT_ID_PATTERN, { message: 'gaClientId must look like 123456789.1234567890' })
  gaClientId?: string;
}
