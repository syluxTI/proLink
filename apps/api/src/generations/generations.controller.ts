import { UseGuards } from '@nestjs/common';
import { PremiumGuard, RequiresPremium } from '../common/guards/premium.guard.js';
import { BadRequestException, Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import { GenerationsService } from './generations.service.js';
import { ProfileInsightService } from './profile-insight.service.js';
import { insightGaps, readInsight } from './generation.prompt.js';
import { AnalyzeProfileDto, CreateGenerationDto } from './dto/generation.dto.js';

@ApiTags('generations')
@ApiBearerAuth()
@Controller('generations')
export class GenerationsController {
  constructor(
    private readonly generations: GenerationsService,
    private readonly insights: ProfileInsightService,
  ) {}

  @Get('usage')
  @ApiOperation({ summary: 'How many of the five AI generations the user already consumed' })
  usage(@CurrentUser() user: AuthenticatedUser) {
    return this.generations.usage(user.id);
  }

  @Get()
  @ApiOperation({ summary: 'The AI generations of the signed-in user with their current status' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.generations.list(user.id);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseGuards(PremiumGuard)
  @RequiresPremium('AI_GENERATION')
  @Post()
  @ApiOperation({ summary: 'Queue an image or video generation anchored on the profile analysis' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateGenerationDto) {
    return this.generations.create(user.id, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One generation of the signed-in user' })
  get(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.generations.get(user.id, id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a generation that has not been delivered yet, without consuming a generation' })
  cancel(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.generations.cancel(user.id, id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseGuards(PremiumGuard)
  @RequiresPremium('AI_GENERATION')
  @Post('profile-analysis')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Analyze a social profile, website or pasted content into a reusable ProfileInsight' })
  async analyze(@CurrentUser() user: AuthenticatedUser, @Body() dto: AnalyzeProfileDto) {
    if (!dto.url && !dto.content) {
      throw new BadRequestException('Informe a URL do perfil ou cole o conteúdo a analisar.');
    }
    const insight = await this.insights.analyze(user.id, {
      platform: dto.platform ?? null,
      url: dto.url ?? null,
      content: dto.content ?? null,
    });
    const stored = readInsight(insight);
    return {
      id: insight.id,
      platform: insight.platform,
      sourceUrl: insight.sourceUrl,
      niche: insight.niche,
      positioning: insight.positioning,
      audience: insight.audience,
      toneOfVoice: insight.toneOfVoice,
      palette: insight.palette,
      formats: insight.formats,
      themes: insight.themes,
      summary: insight.summary,
      ready: stored.usable,
      missingContext: insightGaps(insight),
      analysis: stored.analysis,
    };
  }
}
