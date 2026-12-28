import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { GeoModule } from '../geo/geo.module.js';
import { AccountStatusService } from './account-status.service.js';
import { ActivityInterceptor } from './activity.interceptor.js';
import { TrackingController } from './tracking.controller.js';
import { TrackingService } from './tracking.service.js';

@Global()
@Module({
  imports: [GeoModule],
  controllers: [TrackingController],
  providers: [TrackingService, AccountStatusService, { provide: APP_INTERCEPTOR, useClass: ActivityInterceptor }],
  exports: [TrackingService, AccountStatusService],
})
export class TrackingModule {}
