import { Controller, Get, Header, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../common/decorators/public.decorator.js';
import { GeoService } from './geo.service.js';
import type { GeoResponse } from './geo.types.js';

@ApiTags('geo')
@Public()
@Controller('geo')
export class GeoController {
  constructor(private readonly geo: GeoService) {}

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get()
  @Header('Cache-Control', 'private, max-age=600')
  @Header('Vary', 'Accept-Language')
  @ApiOperation({ summary: 'Approximate region of the caller, from edge headers or an IP lookup' })
  locate(@Req() req: Request): Promise<GeoResponse> {
    return this.geo.resolve(req);
  }
}
