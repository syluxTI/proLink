import { Body, Controller, Get, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import { ProfilesService } from './profiles.service.js';
import { CreateProfileDto, UpdateProfileDto } from './dto/profile.dto.js';

@ApiTags('profile')
@ApiBearerAuth()
@Controller('me/profile')
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  @Get()
  getMine(@CurrentUser() user: AuthenticatedUser) {
    return this.profiles.getMine(user.id);
  }

  @Get('username-available')
  usernameAvailable(@CurrentUser() user: AuthenticatedUser, @Query('username') username = '') {
    return this.profiles.isUsernameAvailable(username, user.id);
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateProfileDto) {
    return this.profiles.create(user.id, dto);
  }

  @Patch()
  update(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateProfileDto) {
    return this.profiles.update(user.id, dto);
  }
}
