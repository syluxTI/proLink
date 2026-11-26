import { Module } from '@nestjs/common';
import { PreviewService } from './preview.service.js';
import { TrailerService } from './trailer.service.js';

@Module({
  providers: [PreviewService, TrailerService],
  exports: [PreviewService, TrailerService],
})
export class TrailersModule {}
