import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PublishModule } from '../publish/publish.module.js';
import { RendersService } from './renders.service.js';

@Module({
  imports: [NotificationsModule, PublishModule],
  providers: [RendersService],
  exports: [RendersService],
})
export class RendersModule {}
