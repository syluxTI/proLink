import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module.js';
import { GmailClient } from './gmail.client.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';

@Module({
  imports: [BillingModule],
  controllers: [PaymentsController],
  providers: [GmailClient, PaymentsService],
})
export class PaymentsModule {}
