import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../common/decorators/public.decorator.js';
import { AnalyticsQueryDto, LinksQueryDto, PageQueryDto, ProfilesQueryDto, SearchQueryDto, SuspendUserDto, UsersQueryDto } from './dto/hub.dto.js';
import type { HubRequest, HubSessionView } from './hub-auth.service.js';
import { HubExceptionFilter } from './hub-exception.filter.js';
import { HubLoopgateService } from './hub-loopgate.service.js';
import { HubGuard } from './hub.guard.js';

enum SocialKind {
  link = 'link',
  icon = 'icon',
}

function sessionOf(req: HubRequest): HubSessionView {
  if (!req.hubSession) throw new UnauthorizedException('Sem sessão');
  return req.hubSession;
}

@ApiTags('hub')
@Public()
@UseGuards(HubGuard)
@UseFilters(HubExceptionFilter)
@Throttle({ default: { limit: 600, ttl: 60_000 } })
@Controller('v1/loopgate')
export class HubLoopgateController {
  constructor(private readonly loopgate: HubLoopgateService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Totals of profiles, links, clicks and views' })
  overview() {
    return this.loopgate.overview();
  }

  @Get('profiles')
  profiles(@Query() query: ProfilesQueryDto) {
    return this.loopgate.profiles(query);
  }

  @Get('profiles/:id')
  profile(@Param('id', ParseUUIDPipe) id: string) {
    return this.loopgate.profile(id);
  }

  @Get('links')
  links(@Query() query: LinksQueryDto) {
    return this.loopgate.links(query);
  }

  @Get('domains')
  domains() {
    return this.loopgate.domains();
  }

  @Get('users')
  @ApiOperation({ summary: 'Accounts with status, usage time and last access' })
  users(@Query() query: UsersQueryDto) {
    return this.loopgate.users(query);
  }

  @Get('users/:id')
  user(@Param('id', ParseUUIDPipe) id: string) {
    return this.loopgate.user(id);
  }

  @Get('users/:id/activity')
  userActivity(@Param('id', ParseUUIDPipe) id: string, @Query() query: PageQueryDto) {
    return this.loopgate.activity(query, id);
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('users/:id/suspend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Deactivates an account: sessions are revoked and the public page goes offline' })
  suspend(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SuspendUserDto, @Req() req: HubRequest) {
    return this.loopgate.suspend(id, dto.reason, sessionOf(req), req);
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('users/:id/reactivate')
  @HttpCode(HttpStatus.OK)
  reactivate(@Param('id', ParseUUIDPipe) id: string, @Req() req: HubRequest) {
    return this.loopgate.reactivate(id, sessionOf(req), req);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Delete('users/:id/socials/:kind/:socialId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Removes a social network (tile or icon) from an account' })
  removeSocial(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('kind', new ParseEnumPipe(SocialKind)) kind: SocialKind,
    @Param('socialId', ParseUUIDPipe) socialId: string,
    @Req() req: HubRequest,
  ): Promise<void> {
    return this.loopgate.removeSocial(id, kind, socialId, sessionOf(req), req);
  }

  @Get('activity')
  activity(@Query() query: SearchQueryDto) {
    return this.loopgate.activity(query);
  }

  @Get('analytics')
  analytics(@Query() query: AnalyticsQueryDto) {
    return this.loopgate.analytics(query.days);
  }

  @Get('map')
  @ApiOperation({ summary: 'Accounts with their last known location and the referral links between them' })
  map() {
    return this.loopgate.map();
  }
}
