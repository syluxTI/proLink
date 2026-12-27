import { Module } from '@nestjs/common';
import { SocialIconsController } from './social-icons.controller.js';
import { SocialIconsService } from './social-icons.service.js';

@Module({
  controllers: [SocialIconsController],
  providers: [SocialIconsService],
})
export class SocialIconsModule {}
