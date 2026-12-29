import { describe, expect, it, vi } from 'vitest';
import type { JwtService } from '@nestjs/jwt';
import type { AppEnv } from '../config/env.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { TokenService } from './token.service.js';

const DAY = 24 * 60 * 60 * 1000;

function build(existing: { expiresAt: Date; revokedAt?: Date | null }) {
  const created: { expiresAt: Date }[] = [];
  const create = vi.fn(async ({ data }: { data: { expiresAt: Date } }) => {
    created.push(data);
    return { id: 'novo', ...data };
  });
  const tx = { refreshToken: { create, updateMany: vi.fn(async () => ({ count: 1 })) } };
  const prisma = {
    refreshToken: {
      create,
      findUnique: vi.fn(async () => ({
        id: 'antigo',
        userId: 'u1',
        familyId: 'f1',
        revokedAt: existing.revokedAt ?? null,
        replacedById: null,
        expiresAt: existing.expiresAt,
      })),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    $transaction: vi.fn(async (run: (client: typeof tx) => Promise<void>) => run(tx)),
  };
  const env = { refreshTokenTtlDays: 10 } as AppEnv;
  const service = new TokenService(env, {} as JwtService, prisma as unknown as PrismaService);
  return { service, created };
}

describe('TokenService — validade da sessão', () => {
  it('abre a sessão com 10 dias de validade', async () => {
    const { service } = build({ expiresAt: new Date() });
    const issued = await service.issueRefreshToken('u1', {});
    const days = (issued.expiresAt.getTime() - Date.now()) / DAY;
    expect(days).toBeGreaterThan(9.99);
    expect(days).toBeLessThanOrEqual(10);
  });

  it('a rotação mantém o prazo contado do login, sem estender', async () => {
    const expiresAt = new Date(Date.now() + 3 * DAY);
    const { service } = build({ expiresAt });
    const { refresh } = await service.rotateRefreshToken('token', {});
    expect(refresh.expiresAt.getTime()).toBe(expiresAt.getTime());
  });

  it('sessão antiga com prazo maior cai para 10 dias na próxima rotação', async () => {
    const { service } = build({ expiresAt: new Date(Date.now() + 25 * DAY) });
    const { refresh } = await service.rotateRefreshToken('token', {});
    const days = (refresh.expiresAt.getTime() - Date.now()) / DAY;
    expect(days).toBeLessThanOrEqual(10);
    expect(days).toBeGreaterThan(9.99);
  });

  it('recusa a sessão depois do prazo', async () => {
    const { service } = build({ expiresAt: new Date(Date.now() - 1000) });
    await expect(service.rotateRefreshToken('token', {})).rejects.toThrow('Refresh token expired');
  });
});
