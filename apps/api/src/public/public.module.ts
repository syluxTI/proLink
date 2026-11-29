import { Module } from '@nestjs/common';
import { PublicController } from './public.controller.js';
import { PublicService } from './public.service.js';
import { SocialModule } from '../social/social.module.js';

@Module({
  imports: [SocialModule],
  controllers: [PublicController],
  providers: [PublicService],
})
export class PublicModule {}
