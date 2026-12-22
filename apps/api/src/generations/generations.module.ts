import { Module } from '@nestjs/common';
import { TrailersModule } from '../trailers/trailers.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { MEDIA_PROVIDER_CONFIG, loadMediaProviderConfig, type MediaProviderConfig } from './media-provider.config.js';
import { MEDIA_GENERATION_PROVIDER } from './media-provider.js';
import { ReplicateMediaProvider } from './replicate.provider.js';
import { ProfileInsightService } from './profile-insight.service.js';
import { GenerationsService } from './generations.service.js';
import { GenerationsController } from './generations.controller.js';

@Module({
  imports: [TrailersModule, BillingModule],
  controllers: [GenerationsController],
  providers: [
    { provide: MEDIA_PROVIDER_CONFIG, useFactory: (): MediaProviderConfig => loadMediaProviderConfig(process.env) },
    ReplicateMediaProvider,
    { provide: MEDIA_GENERATION_PROVIDER, useExisting: ReplicateMediaProvider },
    ProfileInsightService,
    GenerationsService,
  ],
  exports: [GenerationsService, ProfileInsightService],
})
export class GenerationsModule {}
