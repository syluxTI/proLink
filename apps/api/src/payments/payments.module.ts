import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module.js';
import { PaymentsPulseModule } from './payments.pulse.js';
import { GmailClient } from './gmail.client.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';

@Module({
  imports: [BillingModule, PaymentsPulseModule],
  controllers: [PaymentsController],
  providers: [GmailClient, PaymentsService],
})
export class PaymentsModule {}
