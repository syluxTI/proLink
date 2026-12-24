import { Module } from '@nestjs/common';
import { MetaModule } from '../meta/meta.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { PUBLISH_CONFIG, loadPublishConfig, type PublishConfig } from './publish.config.js';
import { PublishService } from './publish.service.js';
import { YouTubeClient } from './youtube.client.js';

@Module({
  imports: [MetaModule, StorageModule],
  providers: [
    { provide: PUBLISH_CONFIG, useFactory: (): PublishConfig => loadPublishConfig(process.env) },
    YouTubeClient,
    PublishService,
  ],
  exports: [PublishService, YouTubeClient, PUBLISH_CONFIG],
})
export class PublishModule {}
