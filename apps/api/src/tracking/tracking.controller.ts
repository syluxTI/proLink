import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { PageVisitDto, PulseDto } from './dto/tracking.dto.js';
import { TrackingService } from './tracking.service.js';

@ApiTags('tracking')
@Controller()
export class TrackingController {
  constructor(private readonly tracking: TrackingService) {}

  @ApiBearerAuth()
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @Post('me/pulse')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Heartbeat of an open, visible session; adds up the time spent on the platform' })
  pulse(@CurrentUser() user: AuthenticatedUser, @Body() dto: PulseDto, @Req() req: Request) {
    return this.tracking.pulse(user.id, req, dto.seconds);
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('insights/visit')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Registers a visit to the landing page or to a public profile' })
  async visit(@Body() dto: PageVisitDto, @Req() req: Request): Promise<void> {
    await this.tracking.visit(dto, req);
  }
}
