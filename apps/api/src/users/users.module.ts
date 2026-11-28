import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { UsersController } from './users.controller.js';

@Module({
  imports: [AuthModule, BillingModule],
  controllers: [UsersController],
})
export class UsersModule {}
