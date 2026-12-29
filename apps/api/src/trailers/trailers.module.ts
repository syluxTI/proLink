import { Module } from '@nestjs/common';
import { PreviewService } from './preview.service.js';
import { TrailerLibraryService } from './trailer-library.service.js';
import { TrailerService } from './trailer.service.js';

@Module({
  providers: [PreviewService, TrailerService, TrailerLibraryService],
  exports: [PreviewService, TrailerService, TrailerLibraryService],
})
export class TrailersModule {}
