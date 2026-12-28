import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Request } from 'express';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { sha256 } from '../common/utils/crypto.js';
import { GeoService } from '../geo/geo.service.js';
import type { GeoLocation } from '../geo/geo.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { USERNAME_PATTERN } from '../common/utils/username.js';
import { PULSE_MAX_SECONDS, type PageVisitDto } from './dto/tracking.dto.js';

const TOUCH_INTERVAL_MS = 60_000;
const PULSE_SLACK_SECONDS = 5;
const MAX_TRACKED_USERS = 50_000;

export interface ActivityInput {
  type: string;
  method?: string;
  path?: string;
  status?: number;
}

@Injectable()
export class TrackingService {
  private readonly logger = new Logger(TrackingService.name);
  private readonly lastTouch = new Map<string, number>();
  private readonly lastPulse = new Map<string, number>();

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly prisma: PrismaService,
    private readonly geo: GeoService,
  ) {}

  async record(userId: string, req: Request, input: ActivityInput): Promise<void> {
    try {
      const location = await this.locate(req);
      await this.prisma.activityEvent.create({
        data: {
          userId,
          type: input.type.slice(0, 96),
          method: input.method?.slice(0, 8) ?? null,
          path: input.path?.slice(0, 255) ?? null,
          status: input.status ?? null,
          ip: location.ip?.slice(0, 64) ?? null,
          country: location.country,
          region: location.region,
          city: location.city,
          userAgent: this.userAgent(req),
        },
      });
      await this.touch(userId, req, location, true);
    } catch (error) {
      this.logger.warn(`Activity ${input.type} of ${userId} not recorded: ${this.reason(error)}`);
    }
  }

  async touch(userId: string, req: Request, known?: GeoLocation, force = false): Promise<void> {
    const now = Date.now();
    const previous = this.lastTouch.get(userId) ?? 0;
    if (!force && now - previous < TOUCH_INTERVAL_MS) return;
    this.remember(this.lastTouch, userId, now);
    try {
      const location = known ?? (await this.locate(req));
      const seenAt = new Date(now);
      await this.prisma.user.update({
        where: { id: userId },
        data: {
          lastSeenAt: seenAt,
          ...(location.country ? { lastCountry: location.country, lastCity: location.city } : {}),
        },
      });
      if (!location.country) return;
      const key = { userId, country: location.country, region: location.region ?? '', city: location.city ?? '' };
      await this.prisma.accessLocation.upsert({
        where: { userId_country_region_city: key },
        create: { ...key, latitude: location.latitude, longitude: location.longitude, firstSeenAt: seenAt, lastSeenAt: seenAt },
        update: {
          hits: { increment: 1 },
          lastSeenAt: seenAt,
          ...(location.latitude !== null && location.longitude !== null
            ? { latitude: location.latitude, longitude: location.longitude }
            : {}),
        },
      });
    } catch (error) {
      this.logger.warn(`Presence of ${userId} not recorded: ${this.reason(error)}`);
    }
  }

  async pulse(userId: string, req: Request, seconds: number): Promise<{ credited: number }> {
    const now = Date.now();
    const previous = this.lastPulse.get(userId);
    const elapsed = previous === undefined ? PULSE_MAX_SECONDS : Math.floor((now - previous) / 1000) + PULSE_SLACK_SECONDS;
    const credited = Math.max(0, Math.min(seconds, PULSE_MAX_SECONDS, elapsed));
    this.remember(this.lastPulse, userId, now);
    if (credited > 0) {
      const day = new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate()));
      await this.prisma.$transaction([
        this.prisma.usageDay.upsert({
          where: { userId_day: { userId, day } },
          create: { userId, day, seconds: credited },
          update: { seconds: { increment: credited } },
        }),
        this.prisma.user.update({ where: { id: userId }, data: { activeSeconds: { increment: credited } } }),
      ]);
    }
    await this.touch(userId, req);
    return { credited };
  }

  async visit(dto: PageVisitDto, req: Request): Promise<void> {
    let profileId: string | null = null;
    if (dto.scope === 'PROFILE') {
      const username = dto.username?.toLowerCase() ?? '';
      if (!USERNAME_PATTERN.test(username)) return;
      const profile = await this.prisma.profile.findFirst({
        where: { username, isPublished: true, user: { suspendedAt: null, deletedAt: null } },
        select: { id: true },
      });
      if (!profile) return;
      profileId = profile.id;
    }
    const location = await this.locate(req);
    await this.prisma.pageVisit.create({
      data: {
        scope: dto.scope,
        profileId,
        path: dto.path?.slice(0, 255) ?? null,
        referrerHost: this.referrerHost(dto.referrer ?? req.headers.referer),
        visitorKey: this.visitorKey(location.ip, req),
        country: location.country,
        region: location.region,
        city: location.city,
      },
    });
  }

  private async locate(req: Request): Promise<GeoLocation> {
    return this.geo.resolve(req);
  }

  private visitorKey(ip: string | null, req: Request): string | null {
    if (!ip) return null;
    const day = new Date().toISOString().slice(0, 10);
    return sha256(`${this.env.jwtAccessSecret}|${day}|${ip}|${this.userAgent(req) ?? ''}`).slice(0, 32);
  }

  private referrerHost(raw: unknown): string | null {
    if (typeof raw !== 'string' || raw.length === 0) return null;
    try {
      const host = new URL(raw).hostname.toLowerCase().replace(/^www\./, '');
      if (!host) return null;
      const own = new Set([this.env.publicUrl, ...this.env.webOrigins].map((origin) => new URL(origin).hostname.toLowerCase().replace(/^www\./, '')));
      return own.has(host) ? null : host.slice(0, 255);
    } catch {
      return null;
    }
  }

  private userAgent(req: Request): string | null {
    const raw = req.headers['user-agent'];
    return typeof raw === 'string' && raw.length > 0 ? raw.slice(0, 255) : null;
  }

  private remember(map: Map<string, number>, userId: string, at: number): void {
    if (map.size >= MAX_TRACKED_USERS && !map.has(userId)) {
      const oldest = map.keys().next();
      if (!oldest.done) map.delete(oldest.value);
    }
    map.set(userId, at);
  }

  private reason(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
