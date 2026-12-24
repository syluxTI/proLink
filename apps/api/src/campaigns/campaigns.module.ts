import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { RendersModule } from '../renders/renders.module.js';
import { CampaignLauncherModule } from './launcher/launcher.module.js';
import { CampaignsAdminController } from './campaigns.admin.controller.js';
import { CampaignsController } from './campaigns.controller.js';
import { CampaignsService } from './campaigns.service.js';

@Module({
  imports: [NotificationsModule, RendersModule, CampaignLauncherModule],
  controllers: [CampaignsAdminController, CampaignsController],
  providers: [CampaignsService],
  exports: [CampaignsService],
})
export class CampaignsModule {}
