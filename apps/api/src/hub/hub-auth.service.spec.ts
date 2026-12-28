import { UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { AppEnv } from '../config/env.js';
import { sha256 } from '../common/utils/crypto.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { HubAuthService } from './hub-auth.service.js';
import type { HubMfaService } from './hub-mfa.service.js';
import type { HubUpstreamService } from './hub-upstream.service.js';

const request = { headers: { 'user-agent': 'vitest' }, ip: '::ffff:203.0.113.7' } as unknown as Request;

function build(password: string | undefined = 'uma-senha-bem-comprida', email: string | undefined = 'admin@sylux.test') {
  const env = { hub: { adminEmail: email, adminPassword: password, origins: ['https://sylux.test'], sessionTtlHours: 12, cookieSameSite: 'lax' } } as AppEnv;
  const prisma = {
    hubSession: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 's1', label: 'Console', createdAt: new Date(), ...data })),
      findUnique: vi.fn(),
      update: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    hubAuditEntry: { create: vi.fn(async () => ({})) },
  };
  const upstream = {
    enabled: false,
    session: vi.fn(async () => ({ id: 'sylux-1' })),
    login: vi.fn(async (): Promise<string[]> => ['sx_n_sid=abc; Path=/api/v1']),
  };
  const mfa = {
    begin: vi.fn(async (_email: string, _cookies: string[]) => ({ challenge: 'desafio', expiresAt: new Date().toISOString(), enrollment: null })),
    complete: vi.fn(async () => ({ email: 'admin@sylux.test', enrolled: false, cookies: ['sx_n_sid=abc; Path=/api/v1'] })),
  };
  const service = new HubAuthService(env, prisma as unknown as PrismaService, upstream as unknown as HubUpstreamService, mfa as unknown as HubMfaService);
  return { service, prisma, upstream, mfa };
}

const live = { id: 's1', label: 'Console', createdAt: new Date(), lastSeenAt: new Date(), ip: null, userAgent: null, expiresAt: new Date(Date.now() + 60_000), revokedAt: null };

describe('HubAuthService', () => {
  it('stays closed while the e-mail or the password is not configured', async () => {
    await expect(build('').service.login('admin@sylux.test', 'qualquer', request)).rejects.toThrow('não está habilitado');
    await expect(build(undefined, '').service.login('admin@sylux.test', 'uma-senha-bem-comprida', request)).rejects.toThrow('não está habilitado');
    expect(build(undefined, '').service.enabled).toBe(false);
  });

  it('refuses a wrong e-mail or password with the same answer and leaves a trace', async () => {
    const { service, prisma, mfa } = build();
    await expect(service.login('admin@sylux.test', 'errada', request)).rejects.toThrow('E-mail ou senha incorretos');
    await expect(service.login('outro@sylux.test', 'uma-senha-bem-comprida', request)).rejects.toThrow('E-mail ou senha incorretos');
    expect(mfa.begin).not.toHaveBeenCalled();
    expect(prisma.hubSession.create).not.toHaveBeenCalled();
    expect(prisma.hubAuditEntry.create.mock.calls.map((call) => call[0].data.action)).toEqual(['auth.login.failed', 'auth.login.failed']);
  });

  it('answers the right e-mail and password with a challenge, never with a session', async () => {
    const { service, prisma, mfa } = build();
    await expect(service.login(' Admin@Sylux.test ', 'uma-senha-bem-comprida', request)).resolves.toMatchObject({ challenge: 'desafio' });
    expect(mfa.begin).toHaveBeenCalledWith('admin@sylux.test', [], request);
    expect(prisma.hubSession.create).not.toHaveBeenCalled();
  });

  it('lets the Sylux API check the password and holds its cookies for the second step', async () => {
    const { service, upstream, mfa } = build('');
    upstream.enabled = true;
    await service.login('admin@sylux.test', 'senha-da-sylux', request);
    expect(upstream.login).toHaveBeenCalledWith(request, 'senha-da-sylux');
    expect(mfa.begin).toHaveBeenCalledWith('admin@sylux.test', ['sx_n_sid=abc; Path=/api/v1'], request);

    await expect(service.login('outro@sylux.test', 'senha-da-sylux', request)).rejects.toThrow('E-mail ou senha incorretos');
    expect(upstream.login).toHaveBeenCalledTimes(1);

    upstream.login.mockRejectedValueOnce(new UnauthorizedException('recusado'));
    await expect(service.login('admin@sylux.test', 'errada', request)).rejects.toThrow('E-mail ou senha incorretos');
  });

  it('opens the session only after the code and stores only the hash of its token', async () => {
    const { service, prisma } = build();
    const issued = await service.verifyMfa('desafio', '123456', request);
    const stored = prisma.hubSession.create.mock.calls[0]?.[0].data;
    expect(stored?.['tokenHash']).toBe(sha256(issued.token));
    expect(JSON.stringify(stored)).not.toContain(issued.token);
    expect(stored?.['ip']).toBe('203.0.113.7');
    expect(issued.session.permissions).toEqual(['*']);
    expect(issued.upstreamCookies).toEqual(['sx_n_sid=abc; Path=/api/v1']);
    expect(prisma.hubAuditEntry.create.mock.calls.map((call) => call[0].data.action)).toEqual(['auth.login']);
  });

  it('opens no session for a wrong code and records the attempt', async () => {
    const { service, prisma, mfa } = build();
    mfa.complete.mockRejectedValueOnce(new UnauthorizedException('Código incorreto'));
    await expect(service.verifyMfa('desafio', '000000', request)).rejects.toThrow('Código incorreto');
    expect(prisma.hubSession.create).not.toHaveBeenCalled();
    expect(prisma.hubAuditEntry.create.mock.calls[0]?.[0].data.action).toBe('auth.mfa.failed');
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

  it('asks the Sylux API for the session only when the second step was done here', async () => {
    const { service, prisma, upstream } = build('');
    upstream.enabled = true;
    expect(service.enabled).toBe(true);
    await expect(service.authenticate(request)).rejects.toThrow('Sem sessão');
    expect(upstream.session).not.toHaveBeenCalled();

    const signed = { ...request, cookies: { lg_hub: 'token' } } as unknown as Request;
    prisma.hubSession.findUnique.mockResolvedValueOnce(live);
    await expect(service.authenticate(signed)).resolves.toEqual({ id: 'sylux-1' });
    expect(prisma.hubSession.findUnique).toHaveBeenCalledWith({ where: { tokenHash: sha256('token') } });
    expect(upstream.session).toHaveBeenCalledWith(signed);
  });

  it('matches origins without caring about a trailing slash', () => {
    const { service } = build();
    expect(service.originAllowed('https://sylux.test/')).toBe(true);
    expect(service.originAllowed('https://sylux.test.evil.io')).toBe(false);
  });
});
