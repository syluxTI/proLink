import { IsEmail, IsOptional, IsString, Length, Matches, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class SocialLoginDto {
  @IsString()
  @Length(20, 8192)
  @Matches(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/, { message: 'idToken must be a JWT' })
  idToken!: string;

  @IsOptional()
  @IsString()
  @Length(8, 256)
  nonce?: string;
}

class AppleUserNameDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;
}

export class AppleLoginDto extends SocialLoginDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => AppleUserNameDto)
  name?: AppleUserNameDto;
}

export class DevLoginDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  name?: string;
}
