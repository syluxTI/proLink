import { IsEmail, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

export class SocialLoginDto {
  @IsOptional()
  @IsString()
  @Length(4, 32)
  @Matches(/^[A-Za-z0-9]+$/, { message: 'referralCode must be alphanumeric' })
  referralCode?: string;

  @IsString()
  @Length(20, 8192)
  @Matches(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/, { message: 'idToken must be a JWT' })
  idToken!: string;

  @IsOptional()
  @IsString()
  @Length(8, 256)
  nonce?: string;
}

export class DevLoginDto {
  @IsOptional()
  @IsString()
  @Length(4, 32)
  @Matches(/^[A-Za-z0-9]+$/, { message: 'referralCode must be alphanumeric' })
  referralCode?: string;

  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  name?: string;
}
