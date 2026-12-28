import { All, Controller, NotFoundException, Param, Req, Res, UseFilters, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../common/decorators/public.decorator.js';
import type { HubRequest } from './hub-auth.service.js';
import { HubExceptionFilter } from './hub-exception.filter.js';
import { HubUpstreamService } from './hub-upstream.service.js';
import { HubGuard, HubOpen } from './hub.guard.js';

@ApiExcludeController()
@Public()
@HubOpen()
@UseGuards(HubGuard)
@UseFilters(HubExceptionFilter)
@Throttle({ default: { limit: 600, ttl: 60_000 } })
@Controller('v1')
export class HubGatewayController {
  constructor(private readonly upstream: HubUpstreamService) {}

  @All('*path')
  async relay(@Param('path') path: string | string[], @Req() req: HubRequest, @Res() res: Response): Promise<void> {
    if (!this.upstream.enabled) throw new NotFoundException('Recurso não encontrado');
    const segments = (Array.isArray(path) ? path : path.split('/')).filter((segment) => segment.length > 0);
    if (segments.some((segment) => segment === '.' || segment === '..')) throw new NotFoundException('Recurso não encontrado');
    await this.upstream.forward(req, res, segments.map(encodeURIComponent).join('/'));
  }
}
