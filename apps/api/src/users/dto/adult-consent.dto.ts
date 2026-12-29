import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

export class AdultConsentDto {
  @ApiProperty({ description: 'Verdadeiro quando a pessoa declara ter 18 anos ou mais' })
  @IsBoolean()
  adult!: boolean;
}
