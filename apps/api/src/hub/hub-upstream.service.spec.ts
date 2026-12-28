import type { Request, Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppEnv } from '../config/env.js';
import { HubUpstreamService, rewriteSetCookie, toLocalCookieName, toUpstreamCookieName, upstreamCookieHeader } from './hub-upstream.service.js';

const env = { apiPrefix: 'api', hub: { upstreamUrl: 'https://sylux-api.test', upstreamTimeoutMs: 1000 } } as AppEnv;

function request(over: Partial<Record<string, unknown>> = {}): Request {
  return {
    method: 'GET',
    originalUrl: '/api/v1/auth/session',
    ip: '::ffff:203.0.113.7',
    headers: { origin: 'https://sylux.test', cookie: 'lg_refresh=usuario; sx_n_sid=abc%3D1', authorization: 'Bearer usuario' },
    ...over,
  } as unknown as Request;
}

function reply() {
  const headers = new Map<string, unknown>();
  const res = {
    statusCode: 0,
    body: undefined as Buffer | undefined,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    setHeader(name: string, value: unknown) {
      headers.set(name, value);
    },
    end(chunk?: Buffer) {
      this.body = chunk;
    },
  };
  return { res, headers };
}

function upstreamAnswers(...answers: globalThis.Response[]) {
  const spy = vi.fn(async (_url: URL, _init: RequestInit) => answers.shift() as globalThis.Response);
  vi.stubGlobal('fetch', spy);
  return spy;
}

afterEach(() => vi.unstubAllGlobals());

describe('hub cookie mapping', () => {
  it('round-trips plain and prefixed cookie names', () => {
    for (const name of ['sid', '__Host-sid', '__Secure-sid']) {
      expect(toUpstreamCookieName(toLocalCookieName(name))).toBe(name);
    }
  });

  it('sends the Sylux API only the cookies it issued', () => {
    expect(upstreamCookieHeader('lg_refresh=usuario; sx_n_sid=abc%3D1; lg_hub=x; sx_h_csrf=9')).toBe('sid=abc%3D1; __Host-csrf=9');
    expect(upstreamCookieHeader('lg_refresh=usuario')).toBe('');
    expect(upstreamCookieHeader(undefined)).toBe('');
  });

  it('confines a relayed cookie to the hub routes of this host', () => {
    expect(rewriteSetCookie('__Host-sid=abc; Path=/; Domain=sylux-api.test; HttpOnly; Secure; SameSite=None; Max-Age=3600', '/api')).toBe(
      'sx_h_sid=abc; HttpOnly; Secure; SameSite=None; Max-Age=3600; Path=/api/v1',
    );
    expect(rewriteSetCookie('sid=abc; Path=/v1/auth; HttpOnly', '/api')).toBe('sx_n_sid=abc; HttpOnly; Path=/api/v1/auth');
    expect(rewriteSetCookie('quebrado', '/api')).toBeNull();
  });
});

describe('HubUpstreamService', () => {
  it('accepts the session the Sylux API confirms and asks only once while it is fresh', async () => {
    const fetchSpy = upstreamAnswers(Response.json({ id: 'sess-1', label: 'Admin', permissions: ['*'], expiresAt: null }));
    const service = new HubUpstreamService(env);
    const session = await service.session(request({ originalUrl: '/api/v1/loopgate/users?page=1&pageSize=5' }));
    expect(session).toMatchObject({ id: 'sess-1', label: 'Admin', permissions: ['*'] });
    await service.session(request());
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as [URL, RequestInit];
    const sent = init.headers as Headers;
    expect(url.href).toBe('https://sylux-api.test/v1/auth/session');
    expect(sent.get('cookie')).toBe('sid=abc%3D1');
    expect(sent.get('authorization')).toBeNull();
    expect(sent.get('x-forwarded-for')).toBe('203.0.113.7');
  });

  it('refuses without asking when the browser carries no Sylux cookie', async () => {
    const fetchSpy = upstreamAnswers();
    const service = new HubUpstreamService(env);
    await expect(service.session(request({ headers: { cookie: 'lg_refresh=usuario' } }))).rejects.toThrow('Sem sessão');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('refuses when the Sylux API says the session is gone', async () => {
    upstreamAnswers(new Response('{}', { status: 401 }));
    await expect(new HubUpstreamService(env).session(request())).rejects.toThrow('Sessão expirada');
  });

  it('does not treat an upstream failure as a valid session', async () => {
    upstreamAnswers(new Response('oops', { status: 500 }));
    await expect(new HubUpstreamService(env).session(request())).rejects.toThrow('não confirmou');
  });

  it('asks again after the session is forgotten', async () => {
    const fetchSpy = upstreamAnswers(Response.json({ id: 'sess-1' }), new Response('{}', { status: 401 }));
    const service = new HubUpstreamService(env);
    await service.session(request());
    service.forget(request());
    await expect(service.session(request())).rejects.toThrow('Sessão expirada');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('relays the login and rewrites the cookie it brings back', async () => {
    const answer = new Response(null, { status: 204 });
    answer.headers.append('set-cookie', 'sid=novo; Path=/; HttpOnly; Secure; SameSite=None');
    const fetchSpy = upstreamAnswers(answer);
    const { res, headers } = reply();
    const req = request({ method: 'POST', originalUrl: '/api/v1/auth/login', body: { password: 'segredo' }, headers: { origin: 'https://sylux.test', 'content-type': 'application/json' } });
    await new HubUpstreamService(env).forward(req, res as unknown as Response, 'auth/login');
    const [url, init] = fetchSpy.mock.calls[0] as [URL, RequestInit];
    expect(url.href).toBe('https://sylux-api.test/v1/auth/login');
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"password":"segredo"}');
    expect(res.statusCode).toBe(204);
    expect(headers.get('set-cookie')).toEqual(['sx_n_sid=novo; HttpOnly; Secure; SameSite=None; Path=/api/v1']);
  });

  it('keeps the query string and the upstream status and body', async () => {
    const fetchSpy = upstreamAnswers(Response.json({ error: { code: 'not_found' } }, { status: 404 }));
    const { res } = reply();
    await new HubUpstreamService(env).forward(request({ originalUrl: '/api/v1/vitrine/items?page=2&q=a%20b' }), res as unknown as Response, 'vitrine/items');
    expect((fetchSpy.mock.calls[0] as [URL])[0].href).toBe('https://sylux-api.test/v1/vitrine/items?page=2&q=a%20b');
    expect(res.statusCode).toBe(404);
    expect(JSON.parse(String(res.body))).toEqual({ error: { code: 'not_found' } });
  });

  it('signs in with the password alone and returns the cookies instead of relaying them', async () => {
    const fetchSpy = upstreamAnswers(new Response(null, { status: 204, headers: { 'set-cookie': '__Host-sid=abc; Path=/; HttpOnly; Secure' } }));
    const cookies = await new HubUpstreamService(env).login(request({ method: 'POST', body: { email: 'a@b.c', password: 'segredo' } }), 'segredo');
    expect(cookies).toEqual(['sx_h_sid=abc; HttpOnly; Secure; Path=/api/v1']);
    const [url, init] = fetchSpy.mock.calls[0] as [URL, RequestInit];
    expect(url.href).toBe('https://sylux-api.test/v1/auth/login');
    expect(init.body).toBe(JSON.stringify({ password: 'segredo' }));
  });

  it('tells a refused password apart from a Sylux API failure', async () => {
    const service = new HubUpstreamService(env);
    upstreamAnswers(Response.json({ error: { code: 'unauthorized' } }, { status: 401 }));
    await expect(service.login(request({ method: 'POST' }), 'errada')).rejects.toThrow('E-mail ou senha incorretos');
    upstreamAnswers(new Response(null, { status: 429 }));
    await expect(service.login(request({ method: 'POST' }), 'errada')).rejects.toThrow('Muitas tentativas');
    upstreamAnswers(new Response(null, { status: 500 }));
    await expect(service.login(request({ method: 'POST' }), 'certa')).rejects.toThrow('não concluiu o login');
    upstreamAnswers(new Response(null, { status: 204 }));
    await expect(service.login(request({ method: 'POST' }), 'certa')).rejects.toThrow('não abriu a sessão');
  });

  it('answers 502 when the Sylux API cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed'))));
    const { res } = reply();
    await expect(new HubUpstreamService(env).forward(request(), res as unknown as Response, 'healthz')).rejects.toThrow('fora do ar');
  });
});
