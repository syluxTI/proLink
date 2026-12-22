import { Inject, Logger, Module, type OnModuleInit } from '@nestjs/common';
import { ADS_ENV, validateGoogleAdsEnv, type GoogleAdsEnv } from './ads.config.js';
import { GoogleAdsClient } from './google-ads.client.js';
import { AdsService } from './ads.service.js';

@Module({
  providers: [
    { provide: ADS_ENV, useFactory: (): GoogleAdsEnv => validateGoogleAdsEnv(process.env) },
    GoogleAdsClient,
    AdsService,
  ],
  exports: [AdsService, GoogleAdsClient, ADS_ENV],
})
export class AdsModule implements OnModuleInit {
  private readonly logger = new Logger(AdsModule.name);

  constructor(@Inject(ADS_ENV) private readonly env: GoogleAdsEnv) {}

  onModuleInit(): void {
    if (!this.env.oauthClientId || !this.env.oauthClientSecret || !this.env.refreshToken) {
      this.logger.warn('Google Ads OAuth credentials are incomplete: the Google Ads integration is unavailable');
      return;
    }
    if (!this.env.customerId) {
      this.logger.warn('GOOGLE_ADS_CUSTOMER_ID not configured: only listAccessibleCustomers works until the operating account exists');
    }
    if (!this.env.loginCustomerId) {
      this.logger.warn('GOOGLE_ADS_LOGIN_CUSTOMER_ID not configured: calls will not be routed through the manager account');
    }
  }
}
