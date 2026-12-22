import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { RendersService } from './renders.service.js';

@Module({
  imports: [NotificationsModule],
  providers: [RendersService],
  exports: [RendersService],
})
export class RendersModule {}
