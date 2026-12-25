import { Module } from '@nestjs/common';
import { AdsModule } from '../ads/ads.module.js';
import { CONVERSIONS_ENV, validateConversionsEnv, type ConversionsEnv } from './conversions.config.js';
import { VisitConversionSweepService } from './visit-conversion-sweep.service.js';
import { VisitConversionsService } from './visit-conversions.service.js';

@Module({
  imports: [AdsModule],
  providers: [
    { provide: CONVERSIONS_ENV, useFactory: (): ConversionsEnv => validateConversionsEnv(process.env) },
    VisitConversionsService,
    VisitConversionSweepService,
  ],
  exports: [VisitConversionsService, CONVERSIONS_ENV],
})
export class ConversionsModule {}
