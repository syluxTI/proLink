import { Module } from '@nestjs/common';
import { PaymentsPulseModule } from '../payments/payments.pulse.js';
import { ReferralsModule } from '../referrals/referrals.module.js';
import { BillingController } from './billing.controller.js';
import { BillingService } from './billing.service.js';

@Module({
  imports: [PaymentsPulseModule, ReferralsModule],
  controllers: [BillingController],
  providers: [BillingService],
  exports: [BillingService],
})
export class BillingModule {}
