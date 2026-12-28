import { Module } from '@nestjs/common';
import { NotificationsModule } from '../../notifications/notifications.module.js';
import { MetaModule } from '../../meta/meta.module.js';
import { AdsModule } from '../../ads/ads.module.js';
import { CampaignCopyService } from './campaign-copy.service.js';
import { CampaignLauncherService } from './campaign-launcher.service.js';
import { CampaignReportService } from './campaign-report.service.js';
import { CampaignSpendSyncService } from './campaign-spend-sync.service.js';
import { MetaTargetingResolver } from './meta-targeting.resolver.js';

@Module({
  imports: [NotificationsModule, MetaModule, AdsModule],
  providers: [MetaTargetingResolver, CampaignCopyService, CampaignLauncherService, CampaignSpendSyncService, CampaignReportService],
  exports: [CampaignLauncherService, CampaignSpendSyncService, CampaignReportService],
})
export class CampaignLauncherModule {}
