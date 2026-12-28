import { Body, Controller, Get, HttpStatus, Inject, Post, Req, Res, ServiceUnavailableException, UseFilters, UseGuards } from '@nestjs/common';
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
import { HubUpstreamService } from './hub-upstream.service.js';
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
    private readonly upstream: HubUpstreamService,
  ) {}

  @HubOpen()
  @Get('healthz')
  @ApiOperation({ summary: 'Liveness probe read by the Sylux Hub' })
  async health(@Req() req: HubRequest, @Res() res: Response): Promise<void> {
    if (this.auth.federated) return this.upstream.forward(req, res, 'healthz');
    res.json({ status: 'ok', version: null });
  }

  @HubOpen()
  @Get('readyz')
  @ApiOperation({ summary: 'Readiness probe read by the Sylux Hub' })
  async ready(@Req() req: HubRequest, @Res() res: Response): Promise<void> {
    if (this.auth.federated) return this.upstream.forward(req, res, 'readyz');
    const startedAt = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException('Banco de dados indisponível');
    }
    res.json({ status: 'ok', checks: { database: { status: 'ok', latencyMs: Date.now() - startedAt } } });
  }

  @HubOpen()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('auth/login')
  @ApiOperation({ summary: 'Opens an administrative session for the Sylux Hub' })
  async login(@Body() dto: HubLoginDto, @Req() req: HubRequest, @Res() res: Response): Promise<void> {
    if (this.auth.federated) return this.upstream.forward(req, res, 'auth/login');
    const issued = await this.auth.login(dto.password, req);
    res.cookie(HUB_COOKIE, issued.token, this.cookieOptions(issued.expiresAt));
    res.status(HttpStatus.NO_CONTENT).end();
  }

  @Get('auth/session')
  @ApiOperation({ summary: 'Current administrative session' })
  session(@Req() req: HubRequest) {
    return req.hubSession;
  }

  @HubOpen()
  @Post('auth/logout')
  @ApiOperation({ summary: 'Revokes the current administrative session' })
  async logout(@Req() req: HubRequest, @Res() res: Response): Promise<void> {
    if (this.auth.federated) {
      this.upstream.forget(req);
      return this.upstream.forward(req, res, 'auth/logout');
    }
    await this.auth.logout(readHubCookie(req));
    res.clearCookie(HUB_COOKIE, this.cookieOptions());
    res.status(HttpStatus.NO_CONTENT).end();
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
