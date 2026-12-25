import { Module } from '@nestjs/common';
import { AdsCopyService } from './ads-copy.service.js';
import { AdsImagePlanService } from './ads-image-plan.service.js';
import { ADS_IMAGE_SOURCE, HttpAdsImageSource } from './ads-image.source.js';

@Module({
  providers: [
    AdsCopyService,
    HttpAdsImageSource,
    { provide: ADS_IMAGE_SOURCE, useExisting: HttpAdsImageSource },
    AdsImagePlanService,
  ],
  exports: [AdsCopyService, AdsImagePlanService],
})
export class AdsAssetsModule {}
