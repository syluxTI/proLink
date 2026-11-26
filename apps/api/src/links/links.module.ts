import { Module } from '@nestjs/common';
import { LinksController } from './links.controller.js';
import { LinksService } from './links.service.js';
import { TrailersModule } from '../trailers/trailers.module.js';

@Module({
  imports: [TrailersModule],
  controllers: [LinksController],
  providers: [LinksService],
})
export class LinksModule {}
