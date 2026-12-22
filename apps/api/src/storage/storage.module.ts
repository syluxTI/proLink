import { Global, Module } from '@nestjs/common';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { LocalStorageService } from './local-storage.service.js';
import { S3StorageService } from './s3-storage.service.js';
import { StorageService } from './storage.types.js';

@Global()
@Module({
  providers: [
    {
      provide: StorageService,
      inject: [APP_ENV],
      useFactory: (env: AppEnv): StorageService =>
        env.storage.driver === 's3' ? new S3StorageService(env) : new LocalStorageService(env),
    },
  ],
  exports: [StorageService],
})
export class StorageModule {}
