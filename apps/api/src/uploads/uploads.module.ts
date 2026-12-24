import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module.js';
import { PublicUploadsController } from './uploads-public.controller.js';
import { UploadsController } from './uploads.controller.js';
import { UploadsService } from './uploads.service.js';

@Module({
  imports: [BillingModule],
  controllers: [UploadsController, PublicUploadsController],
  providers: [UploadsService],
  exports: [UploadsService],
})
export class UploadsModule {}
