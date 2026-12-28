import type { Request } from 'express';
import { describe, expect, it } from 'vitest';
import type { AppEnv } from '../config/env.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { HUB_MFA_MAX_ATTEMPTS, HubMfaService } from './hub-mfa.service.js';
import { totpCode, totpStep } from './hub-totp.js';

const request = { headers: {}, ip: '::ffff:203.0.113.7' } as unknown as Request;
const EMAIL = 'admin@sylux.test';

type Row = Record<string, unknown>;

function matches(row: Row, where: Row): boolean {
  return Object.entries(where).every(([key, expected]) => {
    if (key === 'OR') return (expected as Row[]).some((branch) => matches(row, branch));
    if (expected !== null && typeof expected === 'object' && 'lt' in expected) {
      const value = row[key];
      const limit = (expected as { lt: number | Date }).lt;
      return value !== null && value !== undefined && (value as number | Date) < limit;
    }
    return (row[key] ?? null) === expected;
  });
}

function table(defaults: Row) {
  const rows: Row[] = [];
  return {
    rows,
    findUnique: async ({ where }: { where: Row }) => rows.find((row) => matches(row, where)) ?? null,
    create: async ({ data }: { data: Row }) => {
      const row = { id: `id-${rows.length + 1}`, ...defaults, ...data };
      rows.push(row);
      return row;
    },
    updateMany: async ({ where, data }: { where: Row; data: Row }) => {
      const hit = rows.filter((row) => matches(row, where));
      for (const row of hit) {
        for (const [key, value] of Object.entries(data)) {
          if (value !== null && typeof value === 'object' && 'increment' in value) row[key] = (row[key] as number) + (value as { increment: number }).increment;
          else row[key] = value;
        }
      }
      return { count: hit.length };
    },
    deleteMany: async () => ({ count: 0 }),
  };
}

function build(secret = 'a'.repeat(40)) {
  const prisma = {
    hubMfa: table({ lastStep: null, confirmedAt: null }),
    hubMfaChallenge: table({ attempts: 0, consumedAt: null, cookies: null }),
  };
  const service = new HubMfaService({ jwtAccessSecret: secret } as AppEnv, prisma as unknown as PrismaService);
  return { service, prisma };
}

describe('HubMfaService', () => {
  it('hands out the secret only until the authenticator is confirmed', async () => {
    const { service, prisma } = build();
    const first = await service.begin(EMAIL, [], request);
    expect(first.enrollment?.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(first.enrollment?.otpauthUri).toContain(`secret=${first.enrollment?.secret}`);
    expect(String(prisma.hubMfa.rows[0]?.['secret'])).not.toContain(first.enrollment?.secret);
    expect(JSON.stringify(prisma.hubMfaChallenge.rows)).not.toContain(first.challenge);

    const again = await service.begin(EMAIL, [], request);
    expect(again.enrollment?.secret).toBe(first.enrollment?.secret);

    const code = totpCode(first.enrollment?.secret ?? '', totpStep());
    await expect(service.complete(first.challenge, code)).resolves.toEqual({ email: EMAIL, enrolled: true, cookies: [] });
    expect(prisma.hubMfa.rows[0]?.['confirmedAt']).toBeInstanceOf(Date);

    const later = await service.begin(EMAIL, [], request);
    expect(later.enrollment).toBeNull();
  });

  it('keeps the upstream cookies sealed until the code is right', async () => {
    const { service, prisma } = build();
    const started = await service.begin(EMAIL, ['sx_n_sid=abc; Path=/api/v1; HttpOnly'], request);
    expect(String(prisma.hubMfaChallenge.rows[0]?.['cookies'])).not.toContain('abc');
    await expect(service.complete(started.challenge, '000000')).rejects.toThrow('Código incorreto');
    const code = totpCode(started.enrollment?.secret ?? '', totpStep());
    const done = await service.complete(started.challenge, code);
    expect(done.cookies).toEqual(['sx_n_sid=abc; Path=/api/v1; HttpOnly']);
  });

  it('never accepts the same code or the same challenge twice', async () => {
    const { service } = build();
    const first = await service.begin(EMAIL, [], request);
    const code = totpCode(first.enrollment?.secret ?? '', totpStep());
    await service.complete(first.challenge, code);
    await expect(service.complete(first.challenge, code)).rejects.toThrow('expirou');
    const second = await service.begin(EMAIL, [], request);
    await expect(service.complete(second.challenge, code)).rejects.toThrow('já foi usado');
  });

  it('closes the challenge after too many wrong codes or when it expires', async () => {
    const { service, prisma } = build();
    const started = await service.begin(EMAIL, [], request);
    for (let attempt = 0; attempt < HUB_MFA_MAX_ATTEMPTS; attempt += 1) {
      await expect(service.complete(started.challenge, '000000')).rejects.toThrow('Código incorreto');
    }
    const code = totpCode(started.enrollment?.secret ?? '', totpStep());
    await expect(service.complete(started.challenge, code)).rejects.toThrow('expirou');

    const other = await service.begin(EMAIL, [], request);
    const row = prisma.hubMfaChallenge.rows[1];
    if (row) row['expiresAt'] = new Date(Date.now() - 1000);
    await expect(service.complete(other.challenge, code)).rejects.toThrow('expirou');
    await expect(service.complete('desconhecido', code)).rejects.toThrow('expirou');
  });

  it('fails closed when the stored secret was sealed with another key', async () => {
    const { service, prisma } = build();
    await service.begin(EMAIL, [], request);
    const other = new HubMfaService({ jwtAccessSecret: 'b'.repeat(40) } as AppEnv, prisma as unknown as PrismaService);
    await expect(other.begin(EMAIL, [], request)).rejects.toThrow('reconfigurada');
  });
});
