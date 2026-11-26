import {
  BadRequestException,
  Body,
  Controller,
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
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { Public } from '../common/decorators/public.decorator.js';
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import { AuthService, type SessionResult } from './auth.service.js';
import { GoogleVerifier } from './providers/google.verifier.js';
import { AppleVerifier } from './providers/apple.verifier.js';
import { AppleLoginDto, DevLoginDto, SocialLoginDto } from './dto/social-login.dto.js';
import type { ClientMeta } from './token.service.js';

export const REFRESH_COOKIE = 'pl_rt';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly auth: AuthService,
    private readonly google: GoogleVerifier,
    private readonly apple: AppleVerifier,
  ) {}

  @Public()
  @Get('providers')
  @ApiOperation({ summary: 'Public configuration for the sign-in buttons' })
  providers() {
    return {
      google: this.google.enabled ? { clientId: this.env.googleClientId } : null,
      apple: this.apple.enabled ? { clientId: this.env.appleClientId } : null,
      dev: this.env.devAuthEnabled,
    };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('dev')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Development-only login without an identity provider' })
  async dev(@Body() dto: DevLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (!this.env.devAuthEnabled || this.env.nodeEnv === 'production') {
      throw new NotFoundException();
    }
    this.assertSameOriginRequest(req);
    const session = await this.auth.loginWithIdentity(
      {
        provider: 'GOOGLE',
        providerUserId: `dev:${dto.email.toLowerCase()}`,
        email: dto.email.toLowerCase(),
        emailVerified: true,
        name: dto.name,
      },
      this.meta(req),
    );
    return this.respond(res, session);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('google')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Exchange a Google ID token for a session' })
  async google_(@Body() dto: SocialLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.assertSameOriginRequest(req);
    const identity = await this.google.verify(dto.idToken, dto.nonce);
    const session = await this.auth.loginWithIdentity(identity, this.meta(req));
    return this.respond(res, session);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('apple')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Exchange an Apple identity token for a session' })
  async apple_(@Body() dto: AppleLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.assertSameOriginRequest(req);
    const fullName = [dto.name?.firstName, dto.name?.lastName].filter(Boolean).join(' ').trim() || undefined;
    const identity = await this.apple.verify(dto.idToken, dto.nonce, fullName);
    const session = await this.auth.loginWithIdentity(identity, this.meta(req));
    return this.respond(res, session);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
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
      this.clearRefreshCookie(res);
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
