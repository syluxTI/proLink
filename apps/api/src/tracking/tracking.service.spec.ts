import type { Request } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppEnv } from '../config/env.js';
import type { GeoService } from '../geo/geo.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { TrackingService } from './tracking.service.js';

const env = {
  jwtAccessSecret: 'secret-secret-secret-secret-secret',
  publicUrl: 'https://loopgate.test',
  webOrigins: ['https://loopgate.test'],
} as AppEnv;

const place = { ip: '203.0.113.7', country: 'BR', region: 'DF', city: 'Brasília', timezone: null, latitude: -15.78, longitude: -47.93, source: 'provider' as const };

function build() {
  const prisma = {
    $transaction: vi.fn(async (operations: unknown[]) => operations),
    usageDay: { upsert: vi.fn() },
    user: { update: vi.fn(async () => ({})) },
    accessLocation: { upsert: vi.fn(async () => ({})) },
    activityEvent: { create: vi.fn(async () => ({})) },
    pageVisit: { create: vi.fn(async () => ({})) },
    profile: { findFirst: vi.fn() },
  };
  const geo = { resolve: vi.fn(async () => ({ ...place, languages: [], resolvedAt: '' })) };
  const service = new TrackingService(env, prisma as unknown as PrismaService, geo as unknown as GeoService);
  return { service, prisma, geo };
}

const request = { headers: { 'user-agent': 'vitest' }, ip: '203.0.113.7' } as unknown as Request;

describe('TrackingService', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-28T12:00:00Z') }));
  afterEach(() => vi.useRealTimers());

  it('never credits more time than what passed since the previous heartbeat', async () => {
    const { service } = build();
    expect((await service.pulse('u1', request, 30)).credited).toBe(30);
    vi.advanceTimersByTime(10_000);
    expect((await service.pulse('u1', request, 60)).credited).toBe(15);
  });

  it('stores the day of use in UTC and the place of access', async () => {
    const { service, prisma } = build();
    await service.pulse('u1', request, 30);
    expect(prisma.usageDay.upsert.mock.calls[0]?.[0].where.userId_day.day.toISOString()).toBe('2026-12-28T00:00:00.000Z');
    expect(prisma.accessLocation.upsert.mock.calls[0]?.[0].create).toMatchObject({ country: 'BR', city: 'Brasília', latitude: -15.78 });
  });

  it('does not let a failed write break the request being logged', async () => {
    const { service, prisma } = build();
    prisma.activityEvent.create.mockRejectedValueOnce(new Error('db down'));
    await expect(service.record('u1', request, { type: 'POST /me/links' })).resolves.toBeUndefined();
  });

  it('ignores a profile visit for a page that is not public', async () => {
    const { service, prisma } = build();
    prisma.profile.findFirst.mockResolvedValueOnce(null);
    await service.visit({ scope: 'PROFILE', username: 'fulano' }, request);
    expect(prisma.pageVisit.create).not.toHaveBeenCalled();
  });

  it('keeps only the host of an outside referrer and no raw address', async () => {
    const { service, prisma } = build();
    await service.visit({ scope: 'LANDING', referrer: 'https://www.instagram.com/p/abc?x=1' }, request);
    const data = prisma.pageVisit.create.mock.calls[0]?.[0].data;
    expect(data.referrerHost).toBe('instagram.com');
    expect(data.visitorKey).toMatch(/^[0-9a-f]{32}$/);
    expect(JSON.stringify(data)).not.toContain('203.0.113.7');
  });
});
