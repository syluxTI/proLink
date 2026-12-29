import { Module } from '@nestjs/common';
import { LinksController } from './links.controller.js';
import { LinksService } from './links.service.js';
import { LinkCheckService } from './link-check.service.js';
import { SafeBrowsingService } from './safe-browsing.service.js';
import { TrailersModule } from '../trailers/trailers.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { SocialModule } from '../social/social.module.js';

@Module({
  imports: [TrailersModule, BillingModule, SocialModule],
  controllers: [LinksController],
  providers: [LinksService, LinkCheckService, SafeBrowsingService],
})
export class LinksModule {}
