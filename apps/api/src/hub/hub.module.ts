import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { HubAuthController } from './hub-auth.controller.js';
import { HubAuthService } from './hub-auth.service.js';
import { HubLoopgateController } from './hub-loopgate.controller.js';
import { HubLoopgateService } from './hub-loopgate.service.js';
import { HubGuard } from './hub.guard.js';

@Module({
  imports: [AuthModule],
  controllers: [HubAuthController, HubLoopgateController],
  providers: [HubAuthService, HubLoopgateService, HubGuard],
})
export class HubModule {}
