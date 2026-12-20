import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import { CreditsService } from './credits.service.js';

@ApiTags('credits')
@Controller('credits')
export class CreditsController {
  constructor(private readonly credits: CreditsService) {}

  @ApiBearerAuth()
  @Get()
  @ApiOperation({ summary: 'Traffic credit balance and the entries behind it' })
  statement(@CurrentUser() user: AuthenticatedUser, @Query('limit') limit?: string) {
    const parsed = Number(limit);
    return this.credits.statement(user.id, Number.isFinite(parsed) && parsed > 0 ? parsed : undefined);
  }
}
