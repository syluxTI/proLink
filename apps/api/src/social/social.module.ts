import { Module } from '@nestjs/common';
import { TrailersModule } from '../trailers/trailers.module.js';
import { SocialCoverService } from './social-cover.service.js';

@Module({
  imports: [TrailersModule],
  providers: [SocialCoverService],
  exports: [SocialCoverService],
})
export class SocialModule {}
