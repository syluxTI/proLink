import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Request } from 'express';
import { TokenService } from '../auth/token.service.js';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccountStatusService } from '../tracking/account-status.service.js';
import { activityLabel } from '../tracking/activity-type.js';
import type { LinksQueryDto, PageQueryDto, ProfilesQueryDto, SearchQueryDto, UsersQueryDto } from './dto/hub.dto.js';
import { HubAuthService, type HubSessionView } from './hub-auth.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const SERIES_DAYS = 30;
const RECENT_ACTIVITY = 20;
const RECENT_CLICKS = 20;
const TOP_LIMIT = 10;
const MAP_LIMIT = 5_000;
const PROFILE_SORT_LIMIT = 5_000;

interface DayCount {
  day: string;
  count: number;
}

export interface Paged<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

const userRowSelect = {
  id: true,
  email: true,
  name: true,
  avatarUrl: true,
  role: true,
  createdAt: true,
  lastLoginAt: true,
  lastSeenAt: true,
  lastCountry: true,
  lastCity: true,
  activeSeconds: true,
  suspendedAt: true,
  deletedAt: true,
  subscription: { select: { plan: true, status: true } },
  profile: {
    select: {
      username: true,
      displayName: true,
      avatarUrl: true,
      views: true,
      links: { select: { clicks: true } },
    },
  },
} satisfies Prisma.UserSelect;

type UserRowSource = Prisma.UserGetPayload<{ select: typeof userRowSelect }>;

const activitySelect = {
  id: true,
  userId: true,
  type: true,
  method: true,
  path: true,
  status: true,
  ip: true,
  country: true,
  city: true,
  userAgent: true,
  createdAt: true,
  user: { select: { name: true, email: true } },
} satisfies Prisma.ActivityEventSelect;

const peerSelect = {
  id: true,
  name: true,
  avatarUrl: true,
  profile: { select: { username: true, displayName: true, avatarUrl: true } },
} satisfies Prisma.UserSelect;

export interface DomainRow {
  host: string;
  kind: 'public' | 'origin' | 'cookie';
  origin: string | null;
  secure: boolean;
  state: 'verified' | 'pending' | 'failed' | 'unknown';
  checkedAt: string | null;
  detail: string | null;
  profiles: number | null;
}

type ActivitySource = Prisma.ActivityEventGetPayload<{ select: typeof activitySelect }>;

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function since(days: number): Date {
  return new Date(startOfUtcDay(new Date()).getTime() - (days - 1) * DAY_MS);
}

function dayKeys(days: number): string[] {
  const first = since(days).getTime();
  return Array.from({ length: days }, (_unused, index) => new Date(first + index * DAY_MS).toISOString().slice(0, 10));
}

function byDay(rows: DayCount[]): Map<string, number> {
  return new Map(rows.map((row) => [row.day, Number(row.count)]));
}

function paged<T>(items: T[], query: PageQueryDto, total: number): Paged<T> {
  return { items, page: query.page, pageSize: query.pageSize, total };
}

@Injectable()
export class HubLoopgateService {
  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly accounts: AccountStatusService,
    private readonly hubAuth: HubAuthService,
  ) {}

  async overview() {
    const startedAt = Date.now();
    const dayAgo = new Date(Date.now() - DAY_MS);
    const weekAgo = new Date(Date.now() - 7 * DAY_MS);
    const [profiles, published, links, activeLinks, withCover, withTrailer, sums, views, last24h, last7d, trailers, platforms, clicks] =
      await Promise.all([
        this.prisma.profile.count(),
        this.prisma.profile.count({ where: { isPublished: true } }),
        this.prisma.link.count(),
        this.prisma.link.count({ where: { isActive: true } }),
        this.prisma.link.count({ where: { OR: [{ coverUrl: { not: null } }, { autoCoverUrl: { not: null } }] } }),
        this.prisma.link.count({ where: { trailer: { status: 'READY' } } }),
        this.prisma.link.aggregate({ _sum: { clicks: true } }),
        this.prisma.profile.aggregate({ _sum: { views: true } }),
        this.prisma.linkClick.count({ where: { createdAt: { gte: dayAgo } } }),
        this.prisma.linkClick.count({ where: { createdAt: { gte: weekAgo } } }),
        this.prisma.linkTrailer.groupBy({ by: ['status'], _count: { _all: true } }),
        this.prisma.link.groupBy({ by: ['platform'], _count: { _all: true }, _sum: { clicks: true } }),
        this.clicksByDay(SERIES_DAYS),
      ]);
    return {
      status: { state: 'online', latencyMs: Date.now() - startedAt, checkedAt: new Date().toISOString(), detail: null, version: null },
      publicUrl: this.env.publicUrl,
      profiles: { total: profiles, published, unpublished: profiles - published },
      links: { total: links, active: activeLinks, withCover, withTrailer },
      clicks: { total: sums._sum.clicks ?? 0, last24h, last7d },
      views: views._sum.views ?? 0,
      clicksSeries: this.series(clicks, SERIES_DAYS).map(({ date, value }) => ({ date, clicks: value })),
      trailersByStatus: Object.fromEntries(trailers.map((row) => [row.status, row._count._all])),
      topPlatforms: platforms
        .map((row) => ({ platform: row.platform, links: row._count._all, clicks: row._sum.clicks ?? 0 }))
        .sort((a, b) => b.clicks - a.clicks || b.links - a.links)
        .slice(0, TOP_LIMIT),
      claudeEnabled: Boolean(this.env.anthropicApiKey),
    };
  }

  async profiles(query: ProfilesQueryDto) {
    const where: Prisma.ProfileWhereInput = {
      ...(query.status ? { isPublished: query.status === 'published' } : {}),
      ...(query.q
        ? { OR: [{ username: { contains: query.q, mode: 'insensitive' } }, { displayName: { contains: query.q, mode: 'insensitive' } }] }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.profile.count({ where }),
      this.prisma.profile.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { links: { select: { clicks: true, isActive: true } } },
      }),
    ]);
    return paged(
      rows.map((row) => this.profileSummary(row)),
      query,
      total,
    );
  }

  async profile(id: string) {
    const row = await this.prisma.profile.findUnique({
      where: { id },
      include: {
        links: { orderBy: { position: 'asc' }, include: { trailer: true } },
        user: { include: { subscription: true } },
      },
    });
    if (!row) throw new NotFoundException('Perfil não encontrado');
    const linkIds = row.links.map((link) => link.id);
    const [clicks, recent] = await Promise.all([
      this.clicksByDay(SERIES_DAYS, row.id),
      linkIds.length === 0
        ? []
        : this.prisma.linkClick.findMany({ where: { linkId: { in: linkIds } }, orderBy: { createdAt: 'desc' }, take: RECENT_CLICKS }),
    ]);
    const user = row.user;
    return {
      profile: this.profileSummary(row),
      bio: row.bio,
      tasteNotes: row.tasteNotes,
      background: this.background(row.background),
      publicUrl: `${this.env.publicUrl}/${row.username}`,
      account: {
        id: user.id,
        email: user.email,
        emailVerified: user.emailVerified,
        name: user.name,
        avatarUrl: this.media(user.avatarUrl),
        role: user.role,
        lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
        createdAt: user.createdAt.toISOString(),
        deletedAt: user.deletedAt?.toISOString() ?? null,
        subscription: user.subscription
          ? {
              plan: user.subscription.plan,
              status: user.subscription.status,
              startedAt: user.subscription.startedAt.toISOString(),
              currentPeriodEnd: user.subscription.currentPeriodEnd.toISOString(),
              trialUsedAt: user.subscription.trialUsedAt?.toISOString() ?? null,
              canceledAt: user.subscription.canceledAt?.toISOString() ?? null,
            }
          : null,
      },
      links: row.links.map((link) => ({
        id: link.id,
        platform: link.platform,
        label: link.label,
        handle: link.handle,
        url: link.url,
        position: link.position,
        tileSize: link.tileSize,
        isActive: link.isActive,
        clicks: link.clicks,
        coverUrl: this.media(link.coverUrl),
        coverType: link.coverType,
        coverMuted: link.coverMuted,
        autoCoverUrl: this.media(link.autoCoverUrl),
        autoCoverType: link.autoCoverType,
        autoCoverSource: link.autoCoverSource,
        autoCoverAt: link.autoCoverAt?.toISOString() ?? null,
        previewFetchedAt: link.previewFetchedAt?.toISOString() ?? null,
        trailerStatus: link.trailer?.status ?? null,
        trailerSource: link.trailer?.source ?? null,
        trailerModel: link.trailer?.model ?? null,
        trailerError: link.trailer?.error ?? null,
        trailerUpdatedAt: link.trailer?.updatedAt.toISOString() ?? null,
        createdAt: link.createdAt.toISOString(),
        updatedAt: link.updatedAt.toISOString(),
      })),
      clicksSeries: this.series(clicks, SERIES_DAYS).map(({ date, value }) => ({ date, clicks: value })),
      recentClicks: recent.map((click) => ({
        id: click.id.toString(),
        linkId: click.linkId,
        referrer: click.referrer,
        userAgent: click.userAgent,
        createdAt: click.createdAt.toISOString(),
      })),
    };
  }

  async links(query: LinksQueryDto) {
    const where: Prisma.LinkWhereInput = {
      ...(query.platform ? { platform: query.platform } : {}),
      ...(query.active === 'true' ? { isActive: true } : {}),
    };
    const orderBy: Prisma.LinkOrderByWithRelationInput =
      query.sort === 'username' ? { profile: { username: query.direction } } : { [query.sort]: query.direction };
    const [total, rows] = await Promise.all([
      this.prisma.link.count({ where }),
      this.prisma.link.findMany({
        where,
        orderBy: [orderBy, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: { profile: { select: { username: true, displayName: true } }, trailer: { select: { status: true } } },
      }),
    ]);
    const lastClicks =
      rows.length === 0
        ? []
        : await this.prisma.linkClick.groupBy({
            by: ['linkId'],
            where: { linkId: { in: rows.map((row) => row.id) } },
            _max: { createdAt: true },
          });
    const lastClickAt = new Map(lastClicks.map((row) => [row.linkId, row._max.createdAt]));
    return paged(
      rows.map((row) => ({
        id: row.id,
        profileId: row.profileId,
        username: row.profile.username,
        displayName: row.profile.displayName,
        platform: row.platform,
        label: row.label,
        handle: row.handle,
        url: row.url,
        position: row.position,
        tileSize: row.tileSize,
        isActive: row.isActive,
        clicks: row.clicks,
        coverType: row.coverType,
        hasCover: Boolean(row.coverUrl ?? row.autoCoverUrl),
        autoCoverSource: row.autoCoverSource,
        previewFetchedAt: row.previewFetchedAt?.toISOString() ?? null,
        trailerStatus: row.trailer?.status ?? null,
        lastClickAt: lastClickAt.get(row.id)?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      query,
      total,
    );
  }

  async domains(): Promise<DomainRow[]> {
    const profiles = await this.prisma.profile.count({ where: { isPublished: true } });
    const checkedAt = new Date().toISOString();
    const publicHost = new URL(this.env.publicUrl);
    const seen = new Set<string>([publicHost.origin]);
    const rows: DomainRow[] = [
      {
        host: publicHost.host,
        kind: 'public',
        origin: publicHost.origin,
        secure: publicHost.protocol === 'https:',
        state: 'verified',
        checkedAt,
        detail: 'Endereço configurado em PUBLIC_URL',
        profiles,
      },
    ];
    for (const origin of [...this.env.webOrigins, ...this.env.hub.origins]) {
      const parsed = new URL(origin);
      if (seen.has(parsed.origin)) continue;
      seen.add(parsed.origin);
      rows.push({
        host: parsed.host,
        kind: 'origin',
        origin: parsed.origin,
        secure: parsed.protocol === 'https:',
        state: 'verified',
        checkedAt,
        detail: this.env.hub.origins.includes(origin) ? 'Origem autorizada para o hub' : 'Origem autorizada em WEB_ORIGIN',
        profiles: null,
      });
    }
    if (this.env.cookieDomain) {
      rows.push({
        host: this.env.cookieDomain,
        kind: 'cookie',
        origin: null,
        secure: this.env.cookieSecure,
        state: 'unknown',
        checkedAt: null,
        detail: 'Domínio dos cookies de sessão',
        profiles: null,
      });
    }
    return rows;
  }

  async users(query: UsersQueryDto) {
    const where = this.userWhere(query);
    const total = await this.prisma.user.count({ where });
    const skip = (query.page - 1) * query.pageSize;
    if (query.sort === 'clicks' || query.sort === 'views') {
      const byViews = query.sort === 'views';
      const all = await this.prisma.user.findMany({
        where,
        take: PROFILE_SORT_LIMIT,
        select: { id: true, createdAt: true, profile: { select: { views: true, links: { select: { clicks: true } } } } },
      });
      const direction = query.direction === 'asc' ? 1 : -1;
      const ids = all
        .map((user) => ({
          id: user.id,
          at: user.createdAt.getTime(),
          value: byViews ? (user.profile?.views ?? 0) : (user.profile?.links ?? []).reduce((sum, link) => sum + link.clicks, 0),
        }))
        .sort((a, b) => direction * (a.value - b.value) || b.at - a.at)
        .slice(skip, skip + query.pageSize)
        .map((user) => user.id);
      const rows = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: userRowSelect });
      const index = new Map(rows.map((row) => [row.id, row]));
      return paged(
        ids.flatMap((id) => {
          const row = index.get(id);
          return row ? [this.userRow(row)] : [];
        }),
        query,
        total,
      );
    }
    const orderBy: Prisma.UserOrderByWithRelationInput =
      query.sort === 'totalSeconds'
        ? { activeSeconds: query.direction }
        : query.sort === 'lastSeenAt'
          ? { lastSeenAt: { sort: query.direction, nulls: 'last' } }
          : { createdAt: query.direction };
    const rows = await this.prisma.user.findMany({
      where,
      orderBy: [orderBy, { id: 'asc' }],
      skip,
      take: query.pageSize,
      select: userRowSelect,
    });
    return paged(
      rows.map((row) => this.userRow(row)),
      query,
      total,
    );
  }

  async user(id: string) {
    const row = await this.prisma.user.findUnique({
      where: { id },
      select: {
        ...userRowSelect,
        emailVerified: true,
        suspendedReason: true,
        identities: { select: { provider: true } },
        profile: {
          select: {
            ...userRowSelect.profile.select,
            id: true,
            headline: true,
            bio: true,
            isPublished: true,
            links: {
              orderBy: { position: 'asc' },
              select: { id: true, platform: true, label: true, handle: true, url: true, isActive: true, clicks: true, createdAt: true },
            },
            socialIcons: { orderBy: { position: 'asc' }, select: { id: true, platform: true, url: true, createdAt: true } },
          },
        },
      },
    });
    if (!row) throw new NotFoundException('Conta não encontrada');
    const profileId = row.profile?.id ?? null;
    const from = since(SERIES_DAYS);
    const [usageDays, activeDays, locations, invitedBy, invited, clicks, visits, activity] = await Promise.all([
      this.prisma.usageDay.findMany({ where: { userId: id, day: { gte: from } }, orderBy: { day: 'asc' } }),
      this.prisma.usageDay.count({ where: { userId: id, seconds: { gt: 0 } } }),
      this.prisma.accessLocation.findMany({ where: { userId: id }, orderBy: { lastSeenAt: 'desc' }, take: 200 }),
      this.prisma.referral.findFirst({ where: { guestId: id }, include: { host: { select: peerSelect } } }),
      this.prisma.referral.findMany({
        where: { hostId: id, guestId: { not: null } },
        orderBy: { createdAt: 'desc' },
        take: 200,
        include: { guest: { select: peerSelect } },
      }),
      profileId ? this.clicksByDay(SERIES_DAYS, profileId) : Promise.resolve([] as DayCount[]),
      profileId ? this.visitsByDay(SERIES_DAYS, 'PROFILE', profileId) : Promise.resolve([] as DayCount[]),
      this.prisma.activityEvent.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: RECENT_ACTIVITY, select: activitySelect }),
    ]);
    const usage = new Map(usageDays.map((entry) => [entry.day.toISOString().slice(0, 10), entry.seconds]));
    const usageSeries = dayKeys(SERIES_DAYS).map((date) => ({ date, seconds: usage.get(date) ?? 0 }));
    const lastSeven = usageSeries.slice(-7).reduce((sum, entry) => sum + entry.seconds, 0);
    const lastThirty = usageSeries.reduce((sum, entry) => sum + entry.seconds, 0);
    return {
      user: this.userRow(row),
      emailVerified: row.emailVerified,
      providers: [...new Set(row.identities.map((identity) => identity.provider))],
      suspendedAt: row.suspendedAt?.toISOString() ?? null,
      suspendedReason: row.suspendedReason,
      deletedAt: row.deletedAt?.toISOString() ?? null,
      profileId,
      publicUrl: row.profile ? `${this.env.publicUrl}/${row.profile.username}` : null,
      headline: row.profile?.headline ?? null,
      bio: row.profile?.bio ?? null,
      isPublished: row.profile?.isPublished ?? null,
      socials: [
        ...(row.profile?.links ?? []).map((link) => ({
          id: link.id,
          kind: 'link' as const,
          platform: link.platform,
          label: link.label,
          handle: link.handle,
          url: link.url,
          isActive: link.isActive,
          clicks: link.clicks,
          createdAt: link.createdAt.toISOString(),
        })),
        ...(row.profile?.socialIcons ?? []).map((icon) => ({
          id: icon.id,
          kind: 'icon' as const,
          platform: icon.platform,
          label: null,
          handle: null,
          url: icon.url,
          isActive: true,
          clicks: 0,
          createdAt: icon.createdAt.toISOString(),
        })),
      ],
      usage: {
        totalSeconds: row.activeSeconds,
        last7dSeconds: lastSeven,
        last30dSeconds: lastThirty,
        activeDays,
        series: usageSeries,
      },
      locations: locations.map((location) => ({
        id: location.id,
        country: location.country || null,
        region: location.region || null,
        city: location.city || null,
        latitude: location.latitude,
        longitude: location.longitude,
        firstSeenAt: location.firstSeenAt.toISOString(),
        lastSeenAt: location.lastSeenAt.toISOString(),
        hits: location.hits,
      })),
      invitedBy: invitedBy ? this.peer(invitedBy.host, invitedBy.status, invitedBy.joinedAt ?? invitedBy.createdAt) : null,
      invited: invited.flatMap((referral) =>
        referral.guest ? [this.peer(referral.guest, referral.status, referral.joinedAt ?? referral.createdAt)] : [],
      ),
      clicksSeries: this.series(clicks, SERIES_DAYS).map(({ date, value }) => ({ date, clicks: value })),
      visitsSeries: this.series(visits, SERIES_DAYS).map(({ date, value }) => ({ date, visits: value })),
      recentActivity: activity.map((event) => this.activityRow(event)),
    };
  }

  async suspend(id: string, reason: string, session: HubSessionView, req: Request) {
    const user = await this.prisma.user.findUnique({ where: { id }, select: { role: true, deletedAt: true, suspendedAt: true } });
    if (!user) throw new NotFoundException('Conta não encontrada');
    if (user.deletedAt) throw new ConflictException('Esta conta já foi excluída pelo titular');
    if (user.role === 'ADMIN') throw new ConflictException('Contas de administrador não podem ser desativadas pelo hub');
    if (!user.suspendedAt) {
      await this.prisma.user.update({ where: { id }, data: { suspendedAt: new Date(), suspendedReason: reason } });
      await this.tokens.revokeAllForUser(id);
      this.accounts.invalidate(id);
      await this.hubAuth.audit(session, 'user.suspend', id, { reason }, req);
    }
    return this.user(id);
  }

  async reactivate(id: string, session: HubSessionView, req: Request) {
    const user = await this.prisma.user.findUnique({ where: { id }, select: { deletedAt: true, suspendedAt: true } });
    if (!user) throw new NotFoundException('Conta não encontrada');
    if (user.deletedAt) throw new ConflictException('Uma conta excluída pelo titular não pode ser reativada');
    if (user.suspendedAt) {
      await this.prisma.user.update({ where: { id }, data: { suspendedAt: null, suspendedReason: null } });
      this.accounts.invalidate(id);
      await this.hubAuth.audit(session, 'user.reactivate', id, null, req);
    }
    return this.user(id);
  }

  async removeSocial(userId: string, kind: 'link' | 'icon', socialId: string, session: HubSessionView, req: Request): Promise<void> {
    const profile = await this.prisma.profile.findUnique({ where: { userId }, select: { id: true } });
    if (!profile) throw new NotFoundException('Esta conta não tem perfil');
    if (kind === 'link') {
      const link = await this.prisma.link.findFirst({
        where: { id: socialId, profileId: profile.id },
        select: { id: true, platform: true, url: true },
      });
      if (!link) throw new NotFoundException('Rede não encontrada nesta conta');
      await this.prisma.link.delete({ where: { id: link.id } });
      await this.hubAuth.audit(session, 'user.social.remove', userId, { kind, platform: link.platform, url: link.url }, req);
      return;
    }
    const icon = await this.prisma.socialIcon.findFirst({
      where: { id: socialId, profileId: profile.id },
      select: { id: true, platform: true, url: true, position: true },
    });
    if (!icon) throw new NotFoundException('Ícone não encontrado nesta conta');
    await this.prisma.$transaction([
      this.prisma.socialIcon.delete({ where: { id: icon.id } }),
      this.prisma.socialIcon.updateMany({
        where: { profileId: profile.id, position: { gt: icon.position } },
        data: { position: { decrement: 1 } },
      }),
    ]);
    await this.hubAuth.audit(session, 'user.social.remove', userId, { kind, platform: icon.platform, url: icon.url }, req);
  }

  async activity(query: SearchQueryDto, userId?: string) {
    const where: Prisma.ActivityEventWhereInput = {
      ...(userId ? { userId } : {}),
      ...(query.q
        ? {
            OR: [
              { type: { contains: query.q, mode: 'insensitive' } },
              { city: { contains: query.q, mode: 'insensitive' } },
              { user: { email: { contains: query.q, mode: 'insensitive' } } },
              { user: { name: { contains: query.q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.activityEvent.count({ where }),
      this.prisma.activityEvent.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: activitySelect,
      }),
    ]);
    return paged(
      rows.map((row) => this.activityRow(row)),
      query,
      total,
    );
  }

  async analytics(days: number) {
    const from = since(days);
    const [landing, profile, clicks, signups, usage, uniqueVisitors, activeUsers, topVisits, referrers, visitCountries, userCountries, platformLinks, platformClicks] =
      await Promise.all([
        this.visitsByDay(days, 'LANDING'),
        this.visitsByDay(days, 'PROFILE'),
        this.clicksByDay(days),
        this.prisma.$queryRaw<DayCount[]>`
          SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day, COUNT(*)::int AS count
          FROM "User" WHERE "createdAt" >= ${from} GROUP BY 1`,
        this.prisma.$queryRaw<DayCount[]>`
          SELECT to_char("day", 'YYYY-MM-DD') AS day, COALESCE(SUM("seconds"), 0)::int AS count
          FROM "UsageDay" WHERE "day" >= ${from} GROUP BY 1`,
        this.prisma.$queryRaw<{ count: number }[]>`
          SELECT COUNT(DISTINCT "visitorKey")::int AS count FROM "PageVisit"
          WHERE "createdAt" >= ${from} AND "visitorKey" IS NOT NULL`,
        this.prisma.user.count({ where: { lastSeenAt: { gte: from }, deletedAt: null } }),
        this.prisma.pageVisit.groupBy({
          by: ['profileId'],
          where: { scope: 'PROFILE', createdAt: { gte: from }, profileId: { not: null } },
          _count: { _all: true },
          orderBy: { _count: { profileId: 'desc' } },
          take: TOP_LIMIT,
        }),
        this.prisma.pageVisit.groupBy({
          by: ['referrerHost'],
          where: { createdAt: { gte: from }, referrerHost: { not: null } },
          _count: { _all: true },
          orderBy: { _count: { referrerHost: 'desc' } },
          take: TOP_LIMIT,
        }),
        this.prisma.pageVisit.groupBy({
          by: ['country'],
          where: { createdAt: { gte: from }, country: { not: null } },
          _count: { _all: true },
        }),
        this.prisma.user.groupBy({ by: ['lastCountry'], where: { lastCountry: { not: null }, deletedAt: null }, _count: { _all: true } }),
        this.prisma.link.groupBy({ by: ['platform'], _count: { _all: true } }),
        this.prisma.$queryRaw<{ platform: string; count: number }[]>`
          SELECT l."platform"::text AS platform, COUNT(*)::int AS count
          FROM "LinkClick" c JOIN "Link" l ON l."id" = c."linkId"
          WHERE c."createdAt" >= ${from} GROUP BY 1`,
      ]);
    const maps = { landing: byDay(landing), profile: byDay(profile), clicks: byDay(clicks), signups: byDay(signups), usage: byDay(usage) };
    const series = dayKeys(days).map((date) => ({
      date,
      landingVisits: maps.landing.get(date) ?? 0,
      profileVisits: maps.profile.get(date) ?? 0,
      clicks: maps.clicks.get(date) ?? 0,
      signups: maps.signups.get(date) ?? 0,
      activeSeconds: maps.usage.get(date) ?? 0,
    }));
    const total = (key: 'landingVisits' | 'profileVisits' | 'clicks' | 'signups' | 'activeSeconds') =>
      series.reduce((sum, bucket) => sum + bucket[key], 0);

    const topIds = topVisits.flatMap((row) => (row.profileId ? [row.profileId] : []));
    const [topProfiles, topClicks] =
      topIds.length === 0
        ? [[], []]
        : await Promise.all([
            this.prisma.profile.findMany({
              where: { id: { in: topIds } },
              select: { id: true, userId: true, username: true, displayName: true, avatarUrl: true, user: { select: { avatarUrl: true } } },
            }),
            this.prisma.$queryRaw<{ profileId: string; count: number }[]>`
              SELECT l."profileId"::text AS "profileId", COUNT(*)::int AS count
              FROM "LinkClick" c JOIN "Link" l ON l."id" = c."linkId"
              WHERE c."createdAt" >= ${from} AND l."profileId" IN (${Prisma.join(topIds.map((id) => Prisma.sql`${id}::uuid`))}) GROUP BY 1`,
          ]);
    const profileIndex = new Map(topProfiles.map((row) => [row.id, row]));
    const clickIndex = new Map(topClicks.map((row) => [row.profileId, Number(row.count)]));

    const countries = new Map<string, { visits: number; users: number }>();
    for (const row of visitCountries) {
      if (row.country) countries.set(row.country, { visits: row._count._all, users: 0 });
    }
    for (const row of userCountries) {
      if (!row.lastCountry) continue;
      const entry = countries.get(row.lastCountry) ?? { visits: 0, users: 0 };
      entry.users = row._count._all;
      countries.set(row.lastCountry, entry);
    }
    const platformClickIndex = new Map(platformClicks.map((row) => [row.platform, Number(row.count)]));

    return {
      days,
      totals: {
        landingVisits: total('landingVisits'),
        profileVisits: total('profileVisits'),
        clicks: total('clicks'),
        signups: total('signups'),
        uniqueVisitors: Number(uniqueVisitors[0]?.count ?? 0),
        activeUsers,
        activeSeconds: total('activeSeconds'),
      },
      series,
      topProfiles: topVisits.flatMap((row) => {
        const found = row.profileId ? profileIndex.get(row.profileId) : undefined;
        if (!found) return [];
        return [
          {
            userId: found.userId,
            profileId: found.id,
            username: found.username,
            displayName: found.displayName,
            avatarUrl: this.media(found.avatarUrl ?? found.user.avatarUrl),
            visits: row._count._all,
            clicks: clickIndex.get(found.id) ?? 0,
          },
        ];
      }),
      topReferrers: referrers.flatMap((row) => (row.referrerHost ? [{ host: row.referrerHost, visits: row._count._all }] : [])),
      countries: [...countries.entries()]
        .map(([country, entry]) => ({ country, ...entry }))
        .sort((a, b) => b.visits - a.visits || b.users - a.users)
        .slice(0, 30),
      platforms: platformLinks
        .map((row) => ({ platform: row.platform, links: row._count._all, clicks: platformClickIndex.get(row.platform) ?? 0 }))
        .sort((a, b) => b.clicks - a.clicks || b.links - a.links),
    };
  }

  async map() {
    const users = await this.prisma.user.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'asc' },
      take: MAP_LIMIT,
      select: {
        id: true,
        name: true,
        email: true,
        avatarUrl: true,
        createdAt: true,
        lastSeenAt: true,
        lastCountry: true,
        lastCity: true,
        activeSeconds: true,
        suspendedAt: true,
        accessLocations: { orderBy: { lastSeenAt: 'desc' }, take: 1 },
        profile: {
          select: {
            username: true,
            displayName: true,
            avatarUrl: true,
            links: { where: { isActive: true }, orderBy: { position: 'asc' }, select: { platform: true, handle: true, url: true } },
            socialIcons: { orderBy: { position: 'asc' }, select: { platform: true, url: true } },
          },
        },
      },
    });
    const ids = new Set(users.map((user) => user.id));
    const referrals = await this.prisma.referral.findMany({
      where: { guestId: { not: null } },
      select: { hostId: true, guestId: true, status: true, joinedAt: true, createdAt: true },
    });
    return {
      nodes: users.map((user) => {
        const place = user.accessLocations[0];
        const seen = new Set<string>();
        const socials = [
          ...(user.profile?.links ?? []),
          ...(user.profile?.socialIcons ?? []).map((icon) => ({ ...icon, handle: null as string | null })),
        ].filter((social) => {
          if (seen.has(social.url)) return false;
          seen.add(social.url);
          return true;
        });
        return {
          userId: user.id,
          name: user.profile?.displayName ?? user.name,
          email: user.email,
          username: user.profile?.username ?? null,
          avatarUrl: this.media(user.profile?.avatarUrl ?? user.avatarUrl),
          state: user.suspendedAt ? 'suspended' : 'active',
          latitude: place?.latitude ?? null,
          longitude: place?.longitude ?? null,
          country: place?.country || user.lastCountry,
          region: place?.region || null,
          city: place?.city || user.lastCity,
          createdAt: user.createdAt.toISOString(),
          lastSeenAt: user.lastSeenAt?.toISOString() ?? null,
          totalSeconds: user.activeSeconds,
          socials: socials.map((social) => ({ platform: social.platform, handle: social.handle, url: social.url })),
        };
      }),
      edges: referrals.flatMap((referral) =>
        referral.guestId && ids.has(referral.hostId) && ids.has(referral.guestId)
          ? [
              {
                hostId: referral.hostId,
                guestId: referral.guestId,
                status: referral.status,
                at: (referral.joinedAt ?? referral.createdAt).toISOString(),
              },
            ]
          : [],
      ),
      generatedAt: new Date().toISOString(),
    };
  }

  private peer(user: Prisma.UserGetPayload<{ select: typeof peerSelect }>, status: string, at: Date) {
    return {
      userId: user.id,
      name: user.profile?.displayName ?? user.name,
      username: user.profile?.username ?? null,
      avatarUrl: this.media(user.profile?.avatarUrl ?? user.avatarUrl),
      status,
      at: at.toISOString(),
    };
  }

  private userWhere(query: UsersQueryDto): Prisma.UserWhereInput {
    const state: Prisma.UserWhereInput =
      query.state === 'active'
        ? { deletedAt: null, suspendedAt: null }
        : query.state === 'suspended'
          ? { deletedAt: null, suspendedAt: { not: null } }
          : query.state === 'deleted'
            ? { deletedAt: { not: null } }
            : {};
    if (!query.q) return state;
    return {
      ...state,
      OR: [
        { email: { contains: query.q, mode: 'insensitive' } },
        { name: { contains: query.q, mode: 'insensitive' } },
        { profile: { username: { contains: query.q, mode: 'insensitive' } } },
        { profile: { displayName: { contains: query.q, mode: 'insensitive' } } },
      ],
    };
  }

  private userRow(row: UserRowSource) {
    const links = row.profile?.links ?? [];
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      avatarUrl: this.media(row.profile?.avatarUrl ?? row.avatarUrl),
      username: row.profile?.username ?? null,
      displayName: row.profile?.displayName ?? null,
      role: row.role,
      state: row.deletedAt ? 'deleted' : row.suspendedAt ? 'suspended' : 'active',
      plan: row.subscription?.plan ?? null,
      subscriptionStatus: row.subscription?.status ?? null,
      createdAt: row.createdAt.toISOString(),
      lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
      lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
      totalSeconds: row.activeSeconds,
      linkCount: links.length,
      clicks: links.reduce((sum, link) => sum + link.clicks, 0),
      views: row.profile?.views ?? 0,
      country: row.lastCountry,
      city: row.lastCity,
    };
  }

  private activityRow(row: ActivitySource) {
    return {
      id: row.id.toString(),
      userId: row.userId,
      userName: row.user.name,
      userEmail: row.user.email,
      type: row.type,
      label: activityLabel(row.type),
      method: row.method,
      path: row.path,
      status: row.status,
      ip: row.ip,
      country: row.country,
      city: row.city,
      userAgent: row.userAgent,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private profileSummary(row: {
    id: string;
    username: string;
    displayName: string;
    headline: string | null;
    avatarUrl: string | null;
    theme: string;
    accentColor: string;
    isPublished: boolean;
    views: number;
    createdAt: Date;
    updatedAt: Date;
    links: { clicks: number; isActive: boolean }[];
  }) {
    return {
      id: row.id,
      username: row.username,
      displayName: row.displayName,
      headline: row.headline,
      avatarUrl: this.media(row.avatarUrl),
      theme: row.theme,
      accentColor: row.accentColor,
      isPublished: row.isPublished,
      views: row.views,
      linkCount: row.links.length,
      activeLinkCount: row.links.filter((link) => link.isActive).length,
      clicks: row.links.reduce((sum, link) => sum + link.clicks, 0),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private background(raw: Prisma.JsonValue | null) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const style = typeof raw['style'] === 'string' ? raw['style'].toUpperCase() : 'AURORA';
    const colors = Array.isArray(raw['colors']) ? raw['colors'].filter((color): color is string => typeof color === 'string') : [];
    return {
      style,
      colors,
      imageUrl: typeof raw['imageUrl'] === 'string' ? this.media(raw['imageUrl']) : null,
      overlay: typeof raw['overlay'] === 'number' ? raw['overlay'] : 0,
      angle: typeof raw['angle'] === 'number' ? raw['angle'] : null,
    };
  }

  private media(url: string | null | undefined): string | null {
    if (!url) return null;
    return url.startsWith('/') ? `${this.env.publicUrl}${url}` : url;
  }

  private series(rows: DayCount[], days: number): { date: string; value: number }[] {
    const index = byDay(rows);
    return dayKeys(days).map((date) => ({ date, value: index.get(date) ?? 0 }));
  }

  private clicksByDay(days: number, profileId?: string): Promise<DayCount[]> {
    const from = since(days);
    if (profileId) {
      return this.prisma.$queryRaw<DayCount[]>`
        SELECT to_char(date_trunc('day', c."createdAt"), 'YYYY-MM-DD') AS day, COUNT(*)::int AS count
        FROM "LinkClick" c JOIN "Link" l ON l."id" = c."linkId"
        WHERE c."createdAt" >= ${from} AND l."profileId" = ${profileId}::uuid GROUP BY 1`;
    }
    return this.prisma.$queryRaw<DayCount[]>`
      SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day, COUNT(*)::int AS count
      FROM "LinkClick" WHERE "createdAt" >= ${from} GROUP BY 1`;
  }

  private visitsByDay(days: number, scope: 'LANDING' | 'PROFILE', profileId?: string): Promise<DayCount[]> {
    const from = since(days);
    if (profileId) {
      return this.prisma.$queryRaw<DayCount[]>`
        SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day, COUNT(*)::int AS count
        FROM "PageVisit" WHERE "createdAt" >= ${from} AND "scope" = ${scope}::"PageVisitScope" AND "profileId" = ${profileId}::uuid GROUP BY 1`;
    }
    return this.prisma.$queryRaw<DayCount[]>`
      SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day, COUNT(*)::int AS count
      FROM "PageVisit" WHERE "createdAt" >= ${from} AND "scope" = ${scope}::"PageVisitScope" GROUP BY 1`;
  }
}
