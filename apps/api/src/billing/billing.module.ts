import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module.js';
import { PaymentsPulseModule } from '../payments/payments.pulse.js';
import { ReferralsModule } from '../referrals/referrals.module.js';
import { TrailersModule } from '../trailers/trailers.module.js';
import { BillingController } from './billing.controller.js';
import { BillingService } from './billing.service.js';
import { EntitlementsService } from './entitlements.service.js';
import { SubscriptionSweepService } from './subscription-sweep.service.js';
import { TrialEndCopyService } from './trial-end-copy.service.js';
import { TrialEndMailService } from './trial-end-mail.service.js';
import { PremiumGuard } from '../common/guards/premium.guard.js';

@Module({
  imports: [AnalyticsModule, PaymentsPulseModule, ReferralsModule, TrailersModule],
  controllers: [BillingController],
  providers: [
    BillingService,
    EntitlementsService,
    PremiumGuard,
    SubscriptionSweepService,
    TrialEndCopyService,
    TrialEndMailService,
  ],
  exports: [BillingService, EntitlementsService, PremiumGuard],
})
export class BillingModule {}
