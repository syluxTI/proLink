import type { Ga4Service } from '../analytics/ga4.service.js';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createHash } from 'node:crypto';
import { BillingService } from './billing.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { AppEnv } from '../config/env.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const hashOf = (email: string) => createHash('sha256').update(email.trim().toLowerCase(), 'utf8').digest('hex');

describe('trial ancorado no e-mail', () => {
  let prisma: Record<string, Record<string, ReturnType<typeof vi.fn>>>;
  let service: BillingService;
  const firstSeen = new Date('2026-12-01T10:00:00Z');

  beforeEach(() => {
    vi.setSystemTime(new Date('2026-12-20T10:00:00Z'));
    prisma = {
      subscription: {
        findUnique: vi.fn(async () => null),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...data, id: 'sub-1' })),
        update: vi.fn(async (args: { data: Record<string, unknown> }) => ({ id: 'sub-1', ...args.data })),
      },
      user: { findUnique: vi.fn(async () => ({ createdAt: new Date('2026-12-20T09:00:00Z'), email: 'Ana@Example.com ' })) },
      trialGrant: {
        findUnique: vi.fn(async () => ({ emailHash: hashOf('ana@example.com'), firstGrantedAt: firstSeen, grants: 1 })),
        update: vi.fn(async () => undefined),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => data),
      },
    };
    service = new BillingService(
      { trialDays: 7, referral: { rewardCents: 2000 } } as unknown as AppEnv,
      prisma as unknown as PrismaService,
      { send: vi.fn(async () => undefined) } as never,
      { nudge: vi.fn() } as never,
      { convert: vi.fn(async () => undefined) } as never,
      { purchase: vi.fn(async () => undefined) } as never,
      { enabled: false, purchase: vi.fn(async () => false) } as never,
    );
  });

  it('recriar a conta com o mesmo e-mail nao devolve um trial novo', async () => {
    await service.ensure('user-novo');

    const created = prisma.subscription.create.mock.calls[0][0].data;
    expect(created.startedAt).toEqual(firstSeen);
    expect(created.currentPeriodEnd).toEqual(new Date(firstSeen.getTime() + 7 * DAY_MS));
    expect(created.status).toBe('EXPIRED');
    expect(prisma.trialGrant.update).toHaveBeenCalled();
  });

  it('normaliza o e-mail antes de medir, entao maiusculas e espacos nao burlam', async () => {
    await service.ensure('user-novo');

    expect(prisma.trialGrant.findUnique.mock.calls[0][0]).toMatchObject({
      where: { emailHash: hashOf('ana@example.com') },
    });
  });

  it('o primeiro uso daquele e-mail abre o trial normalmente', async () => {
    prisma.trialGrant.findUnique.mockResolvedValue(null);
    const novo = new Date('2026-12-20T09:00:00Z');
    prisma.trialGrant.create.mockResolvedValue({ emailHash: 'x', firstGrantedAt: novo });

    await service.ensure('user-novo');

    const created = prisma.subscription.create.mock.calls[0][0].data;
    expect(created.startedAt).toEqual(novo);
    expect(created.status).toBe('TRIALING');
  });
});
