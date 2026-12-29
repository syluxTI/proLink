import { Module } from '@nestjs/common';
import { TrailersModule } from '../trailers/trailers.module.js';
import { AvatarPaletteService } from './avatar-palette.service.js';
import { SocialCoverService } from './social-cover.service.js';
import { SocialProfileService } from './social-profile.service.js';

@Module({
  imports: [TrailersModule],
  providers: [SocialCoverService, SocialProfileService, AvatarPaletteService],
  exports: [SocialCoverService, SocialProfileService, AvatarPaletteService],
})
export class SocialModule {}
