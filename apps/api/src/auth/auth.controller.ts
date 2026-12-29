import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  NotFoundException,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { Public } from '../common/decorators/public.decorator.js';

const PRODUCAO = process.env['NODE_ENV'] === 'production';
const REFRESH_THROTTLE = PRODUCAO ? { default: { limit: 30, ttl: 60_000 } } : { default: { limit: 10_000, ttl: 60_000 } };
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import { AuthService, type SessionResult } from './auth.service.js';
import { GoogleVerifier } from './providers/google.verifier.js';
import { DevLoginDto, SocialLoginDto } from './dto/social-login.dto.js';
import type { ClientMeta } from './token.service.js';
import { TrackingService } from '../tracking/tracking.service.js';

export const REFRESH_COOKIE = 'pl_rt';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly auth: AuthService,
    private readonly google: GoogleVerifier,
    private readonly tracking: TrackingService,
  ) {}

  @Public()
  @Get('providers')
  @ApiOperation({ summary: 'Public configuration for the sign-in buttons' })
  providers() {
    return {
      google: this.google.enabled ? { clientId: this.env.googleClientId } : null,
      dev: this.env.devAuthEnabled,
    };
  }

  @Public()
  @SkipThrottle()
  @Post('dev')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Development-only login without an identity provider' })
  async dev(@Body() dto: DevLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (!this.env.devAuthEnabled || this.env.nodeEnv === 'production') {
      throw new NotFoundException();
    }
    this.assertSameOriginRequest(req);
    const email = this.devEmail(dto.email);
    const session = await this.auth.loginWithIdentity(
      {
        provider: 'GOOGLE',
        providerUserId: `dev:${email}`,
        email,
        emailVerified: true,
        name: dto.name,
      },
      this.meta(req),
      dto.referralCode,
    );
    this.recordLogin(req, session);
    return this.respond(res, session);
  }

  @Public()
  @SkipThrottle()
  @Post('google')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Exchange a Google ID token for a session' })
  async google_(@Body() dto: SocialLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.assertSameOriginRequest(req);
    const identity = await this.google.verify(dto.idToken, dto.nonce);
    const session = await this.auth.loginWithIdentity(identity, this.meta(req), dto.referralCode);
    this.recordLogin(req, session);
    return this.respond(res, session);
  }

  @Public()
  @Throttle(REFRESH_THROTTLE)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate the refresh cookie and issue a new access token' })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.assertSameOriginRequest(req);
    const presented = this.readRefreshCookie(req);
    if (!presented) {
      throw new UnauthorizedException('No session');
    }
    try {
      const session = await this.auth.refresh(presented, this.meta(req));
      return this.respond(res, session);
    } catch (error) {
      if (error instanceof UnauthorizedException || error instanceof ForbiddenException) {
        this.clearRefreshCookie(res);
      }
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke the current refresh token' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.assertSameOriginRequest(req);
    await this.auth.logout(this.readRefreshCookie(req));
    this.clearRefreshCookie(res);
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke every session of the authenticated user' })
  async logoutAll(@CurrentUser() user: AuthenticatedUser, @Res({ passthrough: true }) res: Response) {
    await this.auth.logoutEverywhere(user.id);
    this.clearRefreshCookie(res);
  }

  private devEmail(raw: string): string {
    const value = raw.trim().toLowerCase();
    const at = value.lastIndexOf('@');
    const localPart = at > 0 ? value.slice(0, at) : value;
    const hostPart = at > 0 ? value.slice(at + 1) : '';
    const local = localPart.replace(/[^a-z0-9._+-]/g, '') || 'dev';
    const host = hostPart.replace(/[^a-z0-9.-]/g, '').replace(/^\.+|\.+$/g, '');
    if (!host) return `${local}@dev.local`;
    return host.includes('.') ? `${local}@${host}` : `${local}@${host}.local`;
  }

  private recordLogin(req: Request, session: SessionResult): void {
    void this.tracking.record(session.user.id, req, { type: session.joined ? 'auth.signup' : 'auth.login', status: HttpStatus.OK });
  }

  private respond(res: Response, session: SessionResult) {
    res.cookie(REFRESH_COOKIE, session.refresh.token, this.cookieOptions(session.refresh.expiresAt));
    return { accessToken: session.accessToken, expiresIn: session.expiresIn, user: session.user };
  }

  private cookieOptions(expires?: Date): CookieOptions {
    return {
      httpOnly: true,
      secure: this.env.cookieSecure,
      sameSite: 'strict',
      domain: this.env.cookieDomain,
      path: `/${this.env.apiPrefix}/auth`,
      expires,
    };
  }

  private clearRefreshCookie(res: Response): void {
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
  }

  private readRefreshCookie(req: Request): string | undefined {
    const cookies = (req as Request & { cookies?: Record<string, string> }).cookies ?? {};
    const value = cookies[REFRESH_COOKIE];
    return typeof value === 'string' && value.length > 0 ? value : undefined;
  }

  private assertSameOriginRequest(req: Request): void {
    if (req.headers['x-requested-with'] !== 'XMLHttpRequest') {
      throw new BadRequestException('Missing X-Requested-With header');
    }
    const origin = req.headers.origin;
    if (origin && !this.env.webOrigins.includes(origin)) {
      throw new BadRequestException('Origin not allowed');
    }
  }

  private meta(req: Request): ClientMeta {
    return { userAgent: req.headers['user-agent'], ip: req.ip };
  }
}
