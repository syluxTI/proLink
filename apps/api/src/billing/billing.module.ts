import { Module } from '@nestjs/common';
import { PaymentsPulseModule } from '../payments/payments.pulse.js';
import { BillingController } from './billing.controller.js';
import { BillingService } from './billing.service.js';

@Module({
  imports: [PaymentsPulseModule],
  controllers: [BillingController],
  providers: [BillingService],
  exports: [BillingService],
})
export class BillingModule {}
