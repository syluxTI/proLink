import { Module } from '@nestjs/common';
import { TrailersModule } from '../trailers/trailers.module.js';
import { RendersModule } from '../renders/renders.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { MEDIA_PROVIDER_CONFIG, loadMediaProviderConfig, type MediaProviderConfig } from './media-provider.config.js';
import { MEDIA_GENERATION_PROVIDER } from './media-provider.js';
import { ClaudeComposerService } from './claude-composer.service.js';
import { ClaudeMediaProvider } from './claude-media.provider.js';
import { ProfileInsightService } from './profile-insight.service.js';
import { GenerationsService } from './generations.service.js';
import { GenerationsController } from './generations.controller.js';

@Module({
  imports: [TrailersModule, RendersModule, BillingModule],
  controllers: [GenerationsController],
  providers: [
    { provide: MEDIA_PROVIDER_CONFIG, useFactory: (): MediaProviderConfig => loadMediaProviderConfig(process.env) },
    ClaudeComposerService,
    ClaudeMediaProvider,
    { provide: MEDIA_GENERATION_PROVIDER, useExisting: ClaudeMediaProvider },
    ProfileInsightService,
    GenerationsService,
  ],
  exports: [GenerationsService, ProfileInsightService],
})
export class GenerationsModule {}
