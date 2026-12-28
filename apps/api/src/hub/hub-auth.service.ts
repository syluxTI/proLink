import { createHash, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, Logger, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { randomToken, sha256 } from '../common/utils/crypto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { HubUpstreamService } from './hub-upstream.service.js';

export const HUB_COOKIE = 'lg_hub';
const SESSION_LABEL = 'Console administrativo';
const SEEN_INTERVAL_MS = 60_000;

export interface HubSessionView {
  id: string;
  label: string;
  createdAt: string;
  expiresAt: string | null;
  lastSeenAt: string | null;
  ip: string | null;
  userAgent: string | null;
  permissions: string[];
}

export interface IssuedHubSession {
  token: string;
  expiresAt: Date;
  session: HubSessionView;
}

export type HubRequest = Request & { hubSession?: HubSessionView };

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

@Injectable()
export class HubAuthService {
  private readonly logger = new Logger(HubAuthService.name);

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly prisma: PrismaService,
    private readonly upstream: HubUpstreamService,
  ) {}

  get federated(): boolean {
    return this.upstream.enabled;
  }

  get enabled(): boolean {
    return this.federated || Boolean(this.env.hub.adminPassword);
  }

  authenticate(req: Request): Promise<HubSessionView> {
    if (this.federated) return this.upstream.session(req);
    const cookies = (req as Request & { cookies?: Record<string, string> }).cookies ?? {};
    const token = cookies[HUB_COOKIE];
    return this.verify(typeof token === 'string' && token.length > 0 ? token : undefined);
  }

  originAllowed(origin: string): boolean {
    return this.env.hub.origins.includes(origin.replace(/\/+$/, ''));
  }

  async login(password: string, req: Request): Promise<IssuedHubSession> {
    const expected = this.env.hub.adminPassword;
    if (!expected) {
      throw new ServiceUnavailableException('O console do hub não está habilitado nesta API');
    }
    if (!timingSafeEqual(digest(password), digest(expected))) {
      this.logger.warn(`Hub sign-in refused for ${this.ip(req) ?? 'unknown address'}`);
      await this.audit(null, 'auth.login.failed', null, null, req);
      throw new UnauthorizedException('Senha incorreta');
    }
    const token = randomToken(48);
    const expiresAt = new Date(Date.now() + this.env.hub.sessionTtlHours * 60 * 60 * 1000);
    const created = await this.prisma.hubSession.create({
      data: {
        tokenHash: sha256(token),
        label: SESSION_LABEL,
        ip: this.ip(req),
        userAgent: this.userAgent(req),
        expiresAt,
        lastSeenAt: new Date(),
      },
    });
    const session = this.view(created);
    await this.audit(session, 'auth.login', null, null, req);
    return { token, expiresAt, session };
  }

  async verify(token: string | undefined): Promise<HubSessionView> {
    if (!token) throw new UnauthorizedException('Sem sessão');
    const found = await this.prisma.hubSession.findUnique({ where: { tokenHash: sha256(token) } });
    if (!found || found.revokedAt || found.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Sessão expirada');
    }
    if (!found.lastSeenAt || Date.now() - found.lastSeenAt.getTime() > SEEN_INTERVAL_MS) {
      const seenAt = new Date();
      await this.prisma.hubSession.update({ where: { id: found.id }, data: { lastSeenAt: seenAt } }).catch(() => undefined);
      found.lastSeenAt = seenAt;
    }
    return this.view(found);
  }

  async logout(token: string | undefined): Promise<void> {
    if (!token) return;
    await this.prisma.hubSession.updateMany({ where: { tokenHash: sha256(token), revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async audit(
    session: HubSessionView | null,
    action: string,
    targetUserId: string | null,
    detail: Prisma.InputJsonObject | null,
    req: Request,
  ): Promise<void> {
    try {
      await this.prisma.hubAuditEntry.create({
        data: { sessionId: session?.id ?? null, actor: session?.label.slice(0, 120) ?? null, action, targetUserId, detail: detail ?? undefined, ip: this.ip(req) },
      });
    } catch (error) {
      this.logger.error(`Hub audit entry ${action} not stored: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private view(row: {
    id: string;
    label: string;
    createdAt: Date;
    expiresAt: Date;
    lastSeenAt: Date | null;
    ip: string | null;
    userAgent: string | null;
  }): HubSessionView {
    return {
      id: row.id,
      label: row.label,
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
      ip: row.ip,
      userAgent: row.userAgent,
      permissions: ['*'],
    };
  }

  private ip(req: Request): string | null {
    return typeof req.ip === 'string' && req.ip.length > 0 ? req.ip.replace(/^::ffff:/i, '').slice(0, 64) : null;
  }

  private userAgent(req: Request): string | null {
    const raw = req.headers['user-agent'];
    return typeof raw === 'string' && raw.length > 0 ? raw.slice(0, 255) : null;
  }
}
