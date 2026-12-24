import { Module } from '@nestjs/common';
import { Ga4Service } from './ga4.service.js';

@Module({
  providers: [Ga4Service],
  exports: [Ga4Service],
})
export class AnalyticsModule {}
