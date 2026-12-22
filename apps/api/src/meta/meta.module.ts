import { Module } from '@nestjs/common';
import { META_CONFIG, loadMetaConfig, type MetaConfig } from './meta.config.js';
import { MetaGraphClient } from './meta.client.js';
import { MetaService } from './meta.service.js';

@Module({
  providers: [
    { provide: META_CONFIG, useFactory: (): MetaConfig => loadMetaConfig(process.env) },
    MetaGraphClient,
    MetaService,
  ],
  exports: [MetaService, MetaGraphClient, META_CONFIG],
})
export class MetaModule {}
