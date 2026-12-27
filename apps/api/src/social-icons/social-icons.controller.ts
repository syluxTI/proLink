import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import { SocialIconsService } from './social-icons.service.js';
import { CreateSocialIconDto, ReorderSocialIconsDto, UpdateSocialIconDto } from './dto/social-icon.dto.js';

@ApiTags('social-icons')
@ApiBearerAuth()
@Controller('me/social-icons')
export class SocialIconsController {
  constructor(private readonly icons: SocialIconsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.icons.list(user.id);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateSocialIconDto) {
    return this.icons.create(user.id, dto);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Put('order')
  reorder(@CurrentUser() user: AuthenticatedUser, @Body() dto: ReorderSocialIconsDto) {
    return this.icons.reorder(user.id, dto);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Patch(':id')
  update(@CurrentUser() user: AuthenticatedUser, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string, @Body() dto: UpdateSocialIconDto) {
    return this.icons.update(user.id, id, dto);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.icons.remove(user.id, id);
  }
}
