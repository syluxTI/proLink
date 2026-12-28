import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Post, Req, Res, ServiceUnavailableException, UseFilters, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Response } from 'express';
import { Public } from '../common/decorators/public.decorator.js';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { HubLoginDto } from './dto/hub.dto.js';
import { HUB_COOKIE, HubAuthService, type HubRequest } from './hub-auth.service.js';
import { HubExceptionFilter } from './hub-exception.filter.js';
import { HubGuard, HubOpen, readHubCookie } from './hub.guard.js';

@ApiTags('hub')
@Public()
@UseGuards(HubGuard)
@UseFilters(HubExceptionFilter)
@Throttle({ default: { limit: 600, ttl: 60_000 } })
@Controller('v1')
export class HubAuthController {
  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly auth: HubAuthService,
    private readonly prisma: PrismaService,
  ) {}

  @HubOpen()
  @Get('healthz')
  @ApiOperation({ summary: 'Liveness probe read by the Sylux Hub' })
  health() {
    return { status: 'ok', version: null };
  }

  @HubOpen()
  @Get('readyz')
  @ApiOperation({ summary: 'Readiness probe read by the Sylux Hub' })
  async ready() {
    const startedAt = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException('Banco de dados indisponível');
    }
    return { status: 'ok', checks: { database: { status: 'ok', latencyMs: Date.now() - startedAt } } };
  }

  @HubOpen()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('auth/login')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Opens an administrative session for the Sylux Hub' })
  async login(@Body() dto: HubLoginDto, @Req() req: HubRequest, @Res({ passthrough: true }) res: Response): Promise<void> {
    const issued = await this.auth.login(dto.password, req);
    res.cookie(HUB_COOKIE, issued.token, this.cookieOptions(issued.expiresAt));
  }

  @Get('auth/session')
  @ApiOperation({ summary: 'Current administrative session' })
  session(@Req() req: HubRequest) {
    return req.hubSession;
  }

  @HubOpen()
  @Post('auth/logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revokes the current administrative session' })
  async logout(@Req() req: HubRequest, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(readHubCookie(req));
    res.clearCookie(HUB_COOKIE, this.cookieOptions());
  }

  private cookieOptions(expires?: Date): CookieOptions {
    return {
      httpOnly: true,
      secure: this.env.cookieSecure,
      sameSite: this.env.hub.cookieSameSite,
      path: `/${this.env.apiPrefix}/v1`,
      expires,
    };
  }
}
