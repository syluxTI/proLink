import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { randomToken, sha256 } from '../common/utils/crypto.js';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator.js';

export interface IssuedRefreshToken {
  token: string;
  expiresAt: Date;
}

export interface ClientMeta {
  userAgent?: string;
  ip?: string;
}

const ROTATION_GRACE_MS = 30_000;

interface AccessPayload {
  sub: string;
  email: string;
  role: 'USER' | 'ADMIN';
}

@Injectable()
export class TokenService {
  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  get accessTtlSeconds(): number {
    return this.env.jwtAccessTtl;
  }

  async signAccessToken(user: AuthenticatedUser): Promise<string> {
    const payload: AccessPayload = { sub: user.id, email: user.email, role: user.role };
    return this.jwt.signAsync(payload, {
      secret: this.env.jwtAccessSecret,
      expiresIn: this.env.jwtAccessTtl,
      issuer: 'lync-api',
      audience: 'lync-web',
    });
  }

  async verifyAccessToken(token: string): Promise<AuthenticatedUser> {
    const payload = await this.jwt.verifyAsync<AccessPayload>(token, {
      secret: this.env.jwtAccessSecret,
      issuer: 'lync-api',
      audience: 'lync-web',
      algorithms: ['HS256'],
    });
    if (!payload.sub || !payload.email) {
      throw new UnauthorizedException('Malformed token');
    }
    return { id: payload.sub, email: payload.email, role: payload.role ?? 'USER' };
  }

  async issueRefreshToken(userId: string, meta: ClientMeta, familyId?: string): Promise<IssuedRefreshToken> {
    const token = randomToken(48);
    const expiresAt = new Date(Date.now() + this.env.refreshTokenTtlDays * 24 * 60 * 60 * 1000);
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: sha256(token),
        familyId: familyId ?? crypto.randomUUID(),
        expiresAt,
        userAgent: meta.userAgent?.slice(0, 255),
        ip: meta.ip?.slice(0, 64),
      },
    });
    return { token, expiresAt };
  }

  async rotateRefreshToken(presented: string, meta: ClientMeta): Promise<{ userId: string; refresh: IssuedRefreshToken }> {
    const tokenHash = sha256(presented);
    const existing = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (!existing) {
      throw new UnauthorizedException('Refresh token is not recognized');
    }
    const withinGrace =
      existing.revokedAt !== null &&
      existing.replacedById !== null &&
      Date.now() - existing.revokedAt.getTime() < ROTATION_GRACE_MS;
    if (existing.revokedAt && !withinGrace) {
      await this.prisma.refreshToken.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Refresh token reuse detected, session revoked');
    }
    if (existing.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Refresh token expired');
    }

    const next = randomToken(48);
    const expiresAt = new Date(
      Math.min(existing.expiresAt.getTime(), Date.now() + this.env.refreshTokenTtlDays * 24 * 60 * 60 * 1000),
    );
    if (withinGrace) {
      await this.prisma.refreshToken.create({
        data: {
          userId: existing.userId,
          tokenHash: sha256(next),
          familyId: existing.familyId,
          expiresAt,
          userAgent: meta.userAgent?.slice(0, 255),
          ip: meta.ip?.slice(0, 64),
        },
      });
      return { userId: existing.userId, refresh: { token: next, expiresAt } };
    }
    await this.prisma.$transaction(async (tx) => {
      const created = await tx.refreshToken.create({
        data: {
          userId: existing.userId,
          tokenHash: sha256(next),
          familyId: existing.familyId,
          expiresAt,
          userAgent: meta.userAgent?.slice(0, 255),
          ip: meta.ip?.slice(0, 64),
        },
      });
      await tx.refreshToken.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: { revokedAt: new Date(), replacedById: created.id },
      });
    });
    return { userId: existing.userId, refresh: { token: next, expiresAt } };
  }

  async revokeRefreshToken(presented: string): Promise<void> {
    await this.prisma.refreshToken.deleteMany({ where: { tokenHash: sha256(presented) } });
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async purgeExpired(): Promise<number> {
    const result = await this.prisma.refreshToken.deleteMany({
      where: { OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } }] },
    });
    return result.count;
  }
}
