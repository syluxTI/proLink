import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import { CampaignsService } from './campaigns.service.js';
import { AuthorizeCampaignDto, SaveCampaignDto } from './dto/campaign.dto.js';

@ApiTags('campaigns')
@ApiBearerAuth()
@Controller('campaigns')
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  @Get('current')
  @ApiOperation({ summary: 'The campaign the user is editing, creating a draft when there is none' })
  current(@CurrentUser() user: AuthenticatedUser) {
    return this.campaigns.current(user.id);
  }

  @Put('current')
  @ApiOperation({ summary: 'Save the channels, tracking tags and budget of the draft campaign' })
  save(@CurrentUser() user: AuthenticatedUser, @Body() dto: SaveCampaignDto) {
    return this.campaigns.save(user.id, dto);
  }

  @Get('current/readiness')
  @ApiOperation({ summary: 'What is still missing before the draft campaign can be submitted, ready to show in the step by step' })
  readiness(@CurrentUser() user: AuthenticatedUser) {
    return this.campaigns.readiness(user.id);
  }

  @Post('current/authorization')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Record or revoke the advertiser authorization to run ads on their behalf' })
  authorize(@CurrentUser() user: AuthenticatedUser, @Body() dto: AuthorizeCampaignDto) {
    return this.campaigns.authorize(user.id, dto);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('current/submit')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Hold the budget and send the campaign to review' })
  submit(@CurrentUser() user: AuthenticatedUser) {
    return this.campaigns.submit(user.id);
  }

  @Post(':id/withdraw')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Take a campaign back to draft and release the held credit' })
  withdraw(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.withdraw(user.id, id);
  }

  @Post(':id/pause')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Pause a running campaign and the ad objects behind it' })
  pause(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.pause(user.id, id);
  }

  @Post(':id/resume')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Resume a paused campaign while there is reserved credit left' })
  resume(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.resume(user.id, id);
  }

  @Get(':id/report')
  @ApiOperation({ summary: 'Impressions, reach, clicks, CPM, CPC, spend and remaining credit per campaign and channel' })
  report(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.report(user.id, id);
  }

  @Get()
  @ApiOperation({ summary: 'Campaigns that already left the draft stage' })
  history(@CurrentUser() user: AuthenticatedUser) {
    return this.campaigns.history(user.id);
  }
}
