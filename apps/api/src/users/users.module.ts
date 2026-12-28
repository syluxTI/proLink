import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { UsersController } from './users.controller.js';
import { UserLocationsService } from './user-locations.service.js';

@Module({
  imports: [AuthModule, BillingModule],
  controllers: [UsersController],
  providers: [UserLocationsService],
})
export class UsersModule {}
