import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { AppEnv } from '../config/env.js';
import { sha256 } from '../common/utils/crypto.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { HubAuthService } from './hub-auth.service.js';
import type { HubUpstreamService } from './hub-upstream.service.js';

const request = { headers: { 'user-agent': 'vitest' }, ip: '::ffff:203.0.113.7' } as unknown as Request;

function build(password: string | undefined = 'uma-senha-bem-comprida') {
  const env = { hub: { adminPassword: password, origins: ['https://sylux.test'], sessionTtlHours: 12, cookieSameSite: 'lax' } } as AppEnv;
  const prisma = {
    hubSession: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 's1', label: 'Console', createdAt: new Date(), ...data })),
      findUnique: vi.fn(),
      update: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    hubAuditEntry: { create: vi.fn(async () => ({})) },
  };
  const upstream = { enabled: false, session: vi.fn(async () => ({ id: 'sylux-1' })) };
  return { service: new HubAuthService(env, prisma as unknown as PrismaService, upstream as unknown as HubUpstreamService), prisma, upstream };
}

describe('HubAuthService', () => {
  it('stays closed while no password is configured', async () => {
    const { service } = build('');
    await expect(service.login('qualquer', request)).rejects.toThrow('não está habilitado');
  });

  it('refuses a wrong password and leaves a trace of the attempt', async () => {
    const { service, prisma } = build();
    await expect(service.login('errada', request)).rejects.toThrow('Senha incorreta');
    expect(prisma.hubSession.create).not.toHaveBeenCalled();
    expect(prisma.hubAuditEntry.create.mock.calls[0]?.[0].data.action).toBe('auth.login.failed');
  });

  it('stores only the hash of the session token', async () => {
    const { service, prisma } = build();
    const issued = await service.login('uma-senha-bem-comprida', request);
    const stored = prisma.hubSession.create.mock.calls[0]?.[0].data;
    expect(stored?.['tokenHash']).toBe(sha256(issued.token));
    expect(JSON.stringify(stored)).not.toContain(issued.token);
    expect(stored?.['ip']).toBe('203.0.113.7');
    expect(issued.session.permissions).toEqual(['*']);
  });

  it('rejects an expired or revoked session', async () => {
    const { service, prisma } = build();
    const base = { id: 's1', label: 'Console', createdAt: new Date(), lastSeenAt: new Date(), ip: null, userAgent: null };
    prisma.hubSession.findUnique.mockResolvedValueOnce({ ...base, expiresAt: new Date(Date.now() - 1000), revokedAt: null });
    await expect(service.verify('t')).rejects.toThrow('Sessão expirada');
    prisma.hubSession.findUnique.mockResolvedValueOnce({ ...base, expiresAt: new Date(Date.now() + 60_000), revokedAt: new Date() });
    await expect(service.verify('t')).rejects.toThrow('Sessão expirada');
    await expect(service.verify(undefined)).rejects.toThrow('Sem sessão');
  });

  it('hands the session check to the Sylux API when one is configured', async () => {
    const { service, prisma, upstream } = build('');
    upstream.enabled = true;
    expect(service.enabled).toBe(true);
    await expect(service.authenticate(request)).resolves.toEqual({ id: 'sylux-1' });
    expect(upstream.session).toHaveBeenCalledWith(request);
    expect(prisma.hubSession.findUnique).not.toHaveBeenCalled();
  });

  it('matches origins without caring about a trailing slash', () => {
    const { service } = build();
    expect(service.originAllowed('https://sylux.test/')).toBe(true);
    expect(service.originAllowed('https://sylux.test.evil.io')).toBe(false);
  });
});
