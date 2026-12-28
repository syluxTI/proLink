import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { HubGuard, HUB_OPEN_KEY } from './hub.guard.js';
import type { HubAuthService } from './hub-auth.service.js';

function context(request: Record<string, unknown>, open = false): ExecutionContext {
  const handler = () => undefined;
  if (open) Reflect.defineMetadata(HUB_OPEN_KEY, true, handler);
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => handler,
    getClass: () => class {},
  } as unknown as ExecutionContext;
}

function guard(verify = vi.fn(async (_request: unknown) => ({ id: 's1' }))) {
  const auth = { originAllowed: (origin: string) => origin === 'https://sylux.test', authenticate: verify } as unknown as HubAuthService;
  return { guard: new HubGuard(new Reflector(), auth), verify };
}

describe('HubGuard', () => {
  it('refuses a browser from an origin that is not the hub', async () => {
    const { guard: g } = guard();
    await expect(g.canActivate(context({ method: 'GET', headers: { origin: 'https://evil.test' }, cookies: { lg_hub: 't' } }))).rejects.toThrow('Origem');
  });

  it('refuses a write that carries no origin', async () => {
    const { guard: g } = guard();
    await expect(g.canActivate(context({ method: 'POST', headers: {}, cookies: { lg_hub: 't' } }))).rejects.toThrow('sem origem');
  });

  it('asks for the session on every route that is not open', async () => {
    const { guard: g, verify } = guard();
    const request: Record<string, unknown> = { method: 'GET', headers: { origin: 'https://sylux.test' }, cookies: { lg_hub: 'token' } };
    await expect(g.canActivate(context(request))).resolves.toBe(true);
    expect(verify).toHaveBeenCalledWith(request);
    expect(request['hubSession']).toEqual({ id: 's1' });
  });

  it('lets the open routes through without a session, still checking the origin', async () => {
    const { guard: g, verify } = guard();
    await expect(g.canActivate(context({ method: 'POST', headers: { origin: 'https://sylux.test' } }, true))).resolves.toBe(true);
    expect(verify).not.toHaveBeenCalled();
  });
});
