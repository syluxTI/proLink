import { UseGuards } from '@nestjs/common';
import { PremiumGuard, RequiresPremium } from '../common/guards/premium.guard.js';
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import { LinksService } from './links.service.js';
import { LinkCheckService } from './link-check.service.js';
import { inspectLink } from './link-safety.js';
import { SafeBrowsingService } from './safe-browsing.service.js';
import { CheckLinkDto, CreateLinkDto, LayoutDto, ReorderLinksDto, TrailerRequestDto, UpdateLinkDto } from './dto/link.dto.js';
import { Throttle } from '@nestjs/throttler';
import { PLATFORMS } from './platforms.js';
import { Public } from '../common/decorators/public.decorator.js';

@ApiTags('links')
@ApiBearerAuth()
@Controller('me/links')
export class LinksController {
  constructor(
    private readonly links: LinksService,
    private readonly checks: LinkCheckService,
    private readonly safeBrowsing: SafeBrowsingService,
  ) {}

  @Public()
  @Get('platforms')
  platforms() {
    return Object.values(PLATFORMS).map((p) => ({ key: p.key, name: p.name, acceptsHandle: Boolean(p.buildUrl), hosts: p.hosts }));
  }

  @Get('capabilities')
  capabilities() {
    return { claude: this.links.claudeEnabled };
  }

  @Throttle({ default: { limit: 40, ttl: 60_000 } })
  @ApiOperation({ summary: 'Diz se o perfil informado existe mesmo, sem criar link' })
  @Post('check')
  @HttpCode(HttpStatus.OK)
  async check(@Body() dto: CheckLinkDto) {
    const typed = dto.url?.trim();
    if (typed) {
      const verdict = inspectLink(typed);
      if (!verdict.safe) {
        return { exists: false, status: 'SUSPICIOUS', threat: verdict.threat, url: typed, handle: null, displayName: null, avatarUrl: null };
      }
      if (await this.safeBrowsing.flagged(typed)) {
        return { exists: false, status: 'SUSPICIOUS', threat: 'SAFE_BROWSING', url: typed, handle: null, displayName: null, avatarUrl: null };
      }
    }
    const result = await this.checks.check(dto);
    const built = result.url ? inspectLink(result.url) : { safe: true, threat: null };
    if (!built.safe) {
      return { ...result, exists: false, status: 'SUSPICIOUS', threat: built.threat };
    }
    if (result.url && !typed && (await this.safeBrowsing.flagged(result.url))) {
      return { ...result, exists: false, status: 'SUSPICIOUS', threat: 'SAFE_BROWSING' };
    }
    return { ...result, threat: null };
  }

  @UseGuards(PremiumGuard)
  @RequiresPremium('VISUAL_EDITING')
  @Put('layout')
  layout(@CurrentUser() user: AuthenticatedUser, @Body() dto: LayoutDto) {
    return this.links.updateLayout(user.id, dto);
  }

  @Throttle({ default: { limit: 12, ttl: 3_600_000 } })
  @UseGuards(PremiumGuard)
  @RequiresPremium('AI_GENERATION')
  @Post(':id/trailer')
  generateTrailer(@CurrentUser() user: AuthenticatedUser, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string, @Body() dto: TrailerRequestDto) {
    return this.links.generateTrailer(user.id, id, dto);
  }

  @Delete(':id/trailer')
  removeTrailer(@CurrentUser() user: AuthenticatedUser, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.links.removeTrailer(user.id, id);
  }

  @Throttle({ default: { limit: 30, ttl: 3_600_000 } })
  @Post(':id/preview')
  refreshPreview(@CurrentUser() user: AuthenticatedUser, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.links.refreshPreview(user.id, id);
  }

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.links.list(user.id);
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateLinkDto) {
    return this.links.create(user.id, dto);
  }

  @Put('order')
  reorder(@CurrentUser() user: AuthenticatedUser, @Body() dto: ReorderLinksDto) {
    return this.links.reorder(user.id, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthenticatedUser, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string, @Body() dto: UpdateLinkDto) {
    return this.links.update(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.links.remove(user.id, id);
  }
}
