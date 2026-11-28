import { Module } from '@nestjs/common';
import { LinksController } from './links.controller.js';
import { LinksService } from './links.service.js';
import { TrailersModule } from '../trailers/trailers.module.js';
import { BillingModule } from '../billing/billing.module.js';

@Module({
  imports: [TrailersModule, BillingModule],
  controllers: [LinksController],
  providers: [LinksService],
})
export class LinksModule {}
