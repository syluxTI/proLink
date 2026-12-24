import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module.js';
import { PaymentsPulseModule } from '../payments/payments.pulse.js';
import { ReferralsModule } from '../referrals/referrals.module.js';
import { BillingController } from './billing.controller.js';
import { BillingService } from './billing.service.js';
import { EntitlementsService } from './entitlements.service.js';
import { PremiumGuard } from '../common/guards/premium.guard.js';

@Module({
  imports: [AnalyticsModule, PaymentsPulseModule, ReferralsModule],
  controllers: [BillingController],
  providers: [BillingService, EntitlementsService, PremiumGuard],
  exports: [BillingService, EntitlementsService, PremiumGuard],
})
export class BillingModule {}
