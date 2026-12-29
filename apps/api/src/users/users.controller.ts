import { Body, Controller, Delete, Get, HttpCode, HttpStatus, NotFoundException, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TokenService } from '../auth/token.service.js';
import { BillingService } from '../billing/billing.service.js';
import { AdultConsentDto } from './dto/adult-consent.dto.js';
import { RecordLocationDto } from './dto/record-location.dto.js';
import { UserLocationsService } from './user-locations.service.js';

@ApiTags('users')
@ApiBearerAuth()
@Controller('me')
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly billing: BillingService,
    private readonly locations: UserLocationsService,
  ) {}

  @Get()
  async me(@CurrentUser() current: AuthenticatedUser) {
    const user = await this.prisma.user.findUnique({
      where: { id: current.id },
      select: {
        id: true,
        email: true,
        name: true,
        avatarUrl: true,
        role: true,
        adult: true,
        createdAt: true,
        identities: { select: { provider: true, createdAt: true } },
        profile: { select: { username: true } },
      },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const { profile, ...rest } = user;
    const overview = await this.billing.overview(current.id);
    return {
      ...rest,
      hasProfile: profile !== null,
      username: profile?.username ?? null,
      subscription: overview.subscription,
    };
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('adult')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Guarda a declaração de maioridade que libera as redes com conteúdo adulto' })
  async setAdult(@CurrentUser() current: AuthenticatedUser, @Body() dto: AdultConsentDto) {
    const updated = await this.prisma.user.update({
      where: { id: current.id },
      data: { adult: dto.adult, adultAt: dto.adult ? new Date() : null },
      select: { adult: true, adultAt: true },
    });
    return { adult: updated.adult, adultAt: updated.adultAt?.toISOString() ?? null };
  }

  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @Post('locations')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Append the location the signed-in user shared from the browser to the account history' })
  recordLocation(@CurrentUser() current: AuthenticatedUser, @Body() dto: RecordLocationDto) {
    return this.locations.record(current.id, dto);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteAccount(@CurrentUser() current: AuthenticatedUser, @Res({ passthrough: true }) res: Response) {
    await this.prisma.$transaction(async (tx) => {
      await tx.profile.deleteMany({ where: { userId: current.id } });
      await tx.identity.deleteMany({ where: { userId: current.id } });
      await tx.activityEvent.deleteMany({ where: { userId: current.id } });
      await tx.accessLocation.deleteMany({ where: { userId: current.id } });
      await tx.usageDay.deleteMany({ where: { userId: current.id } });
      await tx.user.update({
        where: { id: current.id },
        data: {
          deletedAt: new Date(),
          email: `deleted+${current.id}@loopgate.invalid`,
          name: null,
          avatarUrl: null,
          lastCountry: null,
          lastCity: null,
          locations: [],
        },
      });
    });
    await this.tokens.revokeAllForUser(current.id);
    res.clearCookie('pl_rt', { path: '/api/auth' });
  }
}
