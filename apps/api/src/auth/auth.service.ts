import { ForbiddenException, Inject, Injectable, Logger } from '@nestjs/common';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { MailService } from '../mail/mail.service.js';
import { buildAccountWelcomeMail } from '../mail/templates/account-welcome.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ReferralsService } from '../referrals/referrals.service.js';
import { TokenService, type ClientMeta, type IssuedRefreshToken } from './token.service.js';
import type { VerifiedIdentity } from './providers/identity.types.js';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator.js';

export interface SessionResult {
  joined?: boolean;
  accessToken: string;
  expiresIn: number;
  refresh: IssuedRefreshToken;
  user: SessionUser;
}

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  role: 'USER' | 'ADMIN';
  hasProfile: boolean;
  username: string | null;
  adult: boolean;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  welcomeTask: Promise<void> = Promise.resolve();

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly referrals: ReferralsService,
    private readonly mail: MailService,
  ) {}

  async loginWithIdentity(identity: VerifiedIdentity, meta: ClientMeta, referralCode?: string): Promise<SessionResult> {
    let joined = false;
    const user = await this.prisma.$transaction(async (tx) => {
      const linked = await tx.identity.findUnique({
        where: { provider_providerUserId: { provider: identity.provider, providerUserId: identity.providerUserId } },
        include: { user: { include: { profile: { select: { username: true } } } } },
      });
      if (linked) {
        if (linked.user.deletedAt || linked.user.suspendedAt) {
          throw new ForbiddenException('This account has been deactivated');
        }
        return tx.user.update({
          where: { id: linked.userId },
          data: {
            lastLoginAt: new Date(),
            name: linked.user.name ?? identity.name ?? null,
            avatarUrl: linked.user.avatarUrl ?? identity.avatarUrl ?? null,
            emailVerified: linked.user.emailVerified || identity.emailVerified,
          },
          include: { profile: { select: { username: true } } },
        });
      }

      const byEmail = await tx.user.findUnique({
        where: { email: identity.email },
        include: { profile: { select: { username: true } } },
      });
      if (byEmail) {
        if (byEmail.deletedAt || byEmail.suspendedAt) {
          throw new ForbiddenException('This account has been deactivated');
        }
        if (!identity.emailVerified) {
          throw new ForbiddenException('E-mail must be verified by the provider to link this account');
        }
        await tx.identity.create({
          data: { provider: identity.provider, providerUserId: identity.providerUserId, userId: byEmail.id },
        });
        return tx.user.update({
          where: { id: byEmail.id },
          data: {
            lastLoginAt: new Date(),
            name: byEmail.name ?? identity.name ?? null,
            avatarUrl: byEmail.avatarUrl ?? identity.avatarUrl ?? null,
          },
          include: { profile: { select: { username: true } } },
        });
      }

      joined = true;
      return tx.user.create({
        data: {
          email: identity.email,
          emailVerified: identity.emailVerified,
          name: identity.name ?? null,
          avatarUrl: identity.avatarUrl ?? null,
          lastLoginAt: new Date(),
          identities: {
            create: { provider: identity.provider, providerUserId: identity.providerUserId },
          },
        },
        include: { profile: { select: { username: true } } },
      });
    });

    this.logger.log(`User ${user.id} signed in via ${identity.provider}`);
    if (joined) {
      this.welcomeTask = this.sendAccountWelcome(user.email, user.name).catch((error: Error) => {
        this.logger.error(`Welcome e-mail for user ${user.id} failed: ${error.message}`);
      });
    }
    if (joined && referralCode) {
      await this.referrals
        .attachGuest(user.id, referralCode, { ip: meta.ip, userAgent: meta.userAgent })
        .catch((error: Error) => this.logger.warn(`Referral ${referralCode} not attached to ${user.id}: ${error.message}`));
    }
    const session = await this.buildSession(
      {
        id: user.id,
        email: user.email,
        name: user.name,
        avatarUrl: user.avatarUrl,
        role: user.role,
        hasProfile: user.profile !== null,
        username: user.profile?.username ?? null,
        adult: user.adult,
      },
      meta,
    );
    return { ...session, joined };
  }

  async refresh(presented: string, meta: ClientMeta): Promise<SessionResult> {
    const { userId, refresh } = await this.tokens.rotateRefreshToken(presented, meta);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: { select: { username: true } } },
    });
    if (!user || user.deletedAt || user.suspendedAt) {
      await this.tokens.revokeAllForUser(userId);
      throw new ForbiddenException('This account is no longer active');
    }
    const sessionUser: SessionUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      role: user.role,
      hasProfile: user.profile !== null,
      username: user.profile?.username ?? null,
      adult: user.adult,
    };
    const accessToken = await this.tokens.signAccessToken(this.toAuthenticated(sessionUser));
    return { accessToken, expiresIn: this.tokens.accessTtlSeconds, refresh, user: sessionUser };
  }

  async logout(presented: string | undefined): Promise<void> {
    if (presented) {
      await this.tokens.revokeRefreshToken(presented);
    }
  }

  async logoutEverywhere(userId: string): Promise<void> {
    await this.tokens.revokeAllForUser(userId);
  }

  private async sendAccountWelcome(email: string | null, name: string | null): Promise<void> {
    if (!email) return;
    const base = this.env.publicUrl;
    const sent = await this.mail.send(
      buildAccountWelcomeMail({
        to: email,
        firstName: name?.trim().split(/\s+/)[0] ?? null,
        onboardingUrl: `${base}/app/comecar`,
        dashboardUrl: `${base}/app`,
        plansUrl: `${base}/planos`,
      }),
    );
    if (!sent) this.logger.error(`Welcome e-mail to ${email} was not delivered`);
  }

  private async buildSession(user: SessionUser, meta: ClientMeta): Promise<SessionResult> {
    const [accessToken, refresh] = await Promise.all([
      this.tokens.signAccessToken(this.toAuthenticated(user)),
      this.tokens.issueRefreshToken(user.id, meta),
    ]);
    return { accessToken, expiresIn: this.tokens.accessTtlSeconds, refresh, user };
  }

  private toAuthenticated(user: SessionUser): AuthenticatedUser {
    return { id: user.id, email: user.email, role: user.role };
  }
}
