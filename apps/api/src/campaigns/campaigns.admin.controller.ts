import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import { AdminGuard } from '../common/guards/admin.guard.js';
import { CampaignsService } from './campaigns.service.js';
import { RejectCampaignDto } from './dto/campaign.dto.js';

@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller('admin/campaigns')
export class CampaignsAdminController {
  constructor(private readonly campaigns: CampaignsService) {}

  @Get('review')
  @ApiOperation({ summary: 'Campaigns waiting for approval, oldest submission first' })
  queue() {
    return this.campaigns.pendingReview();
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve a campaign in review and schedule it, keeping the budget on hold' })
  approve(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.approve(admin.id, id);
  }

  @Post(':id/relaunch')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Requeue the launch of a scheduled campaign whose channels failed, keeping the credit on hold' })
  relaunch(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.relaunch(admin.id, id);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject a campaign in review, store the reason and give the held credit back' })
  reject(@CurrentUser() admin: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectCampaignDto) {
    return this.campaigns.reject(admin.id, id, dto.reason);
  }
}
