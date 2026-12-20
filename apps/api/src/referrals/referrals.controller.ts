import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../common/decorators/public.decorator.js';
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import { ReferralsService } from './referrals.service.js';
import { TrackReferralDto } from './dto/referral.dto.js';

@ApiTags('referrals')
@Controller('referrals')
export class ReferralsController {
  constructor(private readonly referrals: ReferralsService) {}

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('track')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Register a visit to a shared referral link' })
  track(@Body() dto: TrackReferralDto, @Req() req: Request) {
    return this.referrals.track(dto.code, { ip: req.ip, userAgent: req.headers['user-agent'] });
  }

  @ApiBearerAuth()
  @Get()
  @ApiOperation({ summary: 'Referral link, traffic credit and invited people' })
  overview(@CurrentUser() user: AuthenticatedUser) {
    return this.referrals.overview(user.id);
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post(':id/nudge')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remind an invited person who has not subscribed yet' })
  nudge(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.referrals.nudge(user.id, id);
  }
}
