import { BadGatewayException, GatewayTimeoutException, HttpException, HttpStatus, Inject, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { sha256 } from '../common/utils/crypto.js';
import type { HubSessionView } from './hub-auth.service.js';

export const UPSTREAM_COOKIE_PREFIX = 'sx_';
const HOST_PREFIX = '__Host-';
const SECURE_PREFIX = '__Secure-';
const SESSION_CACHE_TTL_MS = 30_000;
const SESSION_CACHE_MAX = 200;
const VERSION_SEGMENT = 'v1';
const REQUEST_HEADERS = ['accept', 'accept-language', 'content-type', 'origin', 'user-agent', 'x-correlation-id', 'if-match', 'if-none-match'];
const RESPONSE_HEADERS = ['content-type', 'cache-control', 'etag', 'retry-after', 'x-correlation-id', 'location'];

export function toLocalCookieName(name: string): string {
  if (name.startsWith(HOST_PREFIX)) return `${UPSTREAM_COOKIE_PREFIX}h_${name.slice(HOST_PREFIX.length)}`;
  if (name.startsWith(SECURE_PREFIX)) return `${UPSTREAM_COOKIE_PREFIX}s_${name.slice(SECURE_PREFIX.length)}`;
  return `${UPSTREAM_COOKIE_PREFIX}n_${name}`;
}

export function toUpstreamCookieName(name: string): string | null {
  if (!name.startsWith(UPSTREAM_COOKIE_PREFIX)) return null;
  const rest = name.slice(UPSTREAM_COOKIE_PREFIX.length);
  const bare = rest.slice(2);
  if (bare.length === 0) return null;
  if (rest.startsWith('h_')) return `${HOST_PREFIX}${bare}`;
  if (rest.startsWith('s_')) return `${SECURE_PREFIX}${bare}`;
  if (rest.startsWith('n_')) return bare;
  return null;
}

export function upstreamCookieHeader(raw: string | undefined): string {
  if (!raw) return '';
  const kept: string[] = [];
  for (const part of raw.split(';')) {
    const pair = part.trim();
    const cut = pair.indexOf('=');
    if (cut <= 0) continue;
    const name = toUpstreamCookieName(pair.slice(0, cut).trim());
    if (name === null) continue;
    kept.push(`${name}=${pair.slice(cut + 1)}`);
  }
  return kept.join('; ');
}

export function rewriteSetCookie(raw: string, localPrefix: string): string | null {
  const [pair, ...attributes] = raw.split(';').map((part) => part.trim());
  const cut = pair?.indexOf('=') ?? -1;
  if (!pair || cut <= 0) return null;
  const out = [`${toLocalCookieName(pair.slice(0, cut))}=${pair.slice(cut + 1)}`];
  let path = `/${VERSION_SEGMENT}`;
  for (const attribute of attributes) {
    if (attribute.length === 0) continue;
    const key = attribute.split('=')[0]?.trim().toLowerCase();
    if (key === 'domain') continue;
    if (key === 'path') {
      const value = attribute.slice(attribute.indexOf('=') + 1).trim();
      if (value.startsWith(`/${VERSION_SEGMENT}`)) path = value;
      continue;
    }
    out.push(attribute);
  }
  out.push(`Path=${localPrefix}${path}`);
  return out.join('; ');
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

@Injectable()
export class HubUpstreamService {
  private readonly logger = new Logger(HubUpstreamService.name);
  private readonly sessions = new Map<string, { session: HubSessionView; until: number }>();

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  get enabled(): boolean {
    return Boolean(this.env.hub.upstreamUrl);
  }

  async session(req: Request): Promise<HubSessionView> {
    const cookie = upstreamCookieHeader(req.headers.cookie);
    if (cookie.length === 0) throw new UnauthorizedException('Sem sessão');
    const key = sha256(cookie);
    const cached = this.sessions.get(key);
    if (cached && cached.until > Date.now()) return cached.session;
    this.sessions.delete(key);
    const response = await this.call('GET', 'auth/session', '', req, undefined);
    if (response.status === 401 || response.status === 403) throw new UnauthorizedException('Sessão expirada');
    if (!response.ok) {
      this.logger.error(`Sylux API answered ${response.status} to the session check`);
      throw new BadGatewayException('A API da Sylux não confirmou a sessão');
    }
    const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    const id = text(body?.['id']);
    if (!body || !id) throw new BadGatewayException('A API da Sylux devolveu uma sessão sem identificador');
    const permissions = Array.isArray(body['permissions']) ? body['permissions'].filter((entry): entry is string => typeof entry === 'string') : [];
    const session: HubSessionView = {
      id: id.slice(0, 64),
      label: text(body['label']) ?? 'Administrador Sylux',
      createdAt: text(body['createdAt']) ?? new Date().toISOString(),
      expiresAt: text(body['expiresAt']),
      lastSeenAt: text(body['lastSeenAt']),
      ip: text(body['ip']),
      userAgent: text(body['userAgent']),
      permissions,
    };
    if (this.sessions.size >= SESSION_CACHE_MAX) this.sessions.clear();
    this.sessions.set(key, { session, until: Date.now() + SESSION_CACHE_TTL_MS });
    return session;
  }

  async login(req: Request, password: string): Promise<string[]> {
    const response = await this.call('POST', 'auth/login', '', req, JSON.stringify({ password }));
    if ([400, 401, 422].includes(response.status)) throw new UnauthorizedException('E-mail ou senha incorretos');
    if (response.status === 429) throw new HttpException('Muitas tentativas. Aguarde um minuto.', HttpStatus.TOO_MANY_REQUESTS);
    if (!response.ok) {
      this.logger.error(`Sylux API answered ${response.status} to the sign-in`);
      throw new BadGatewayException('A API da Sylux não concluiu o login');
    }
    const cookies = this.localCookies(response);
    if (cookies.length === 0) throw new BadGatewayException('A API da Sylux não abriu a sessão');
    return cookies;
  }

  async logout(req: Request): Promise<string[]> {
    this.forget(req);
    if (upstreamCookieHeader(req.headers.cookie).length === 0) return [];
    const response = await this.call('POST', 'auth/logout', '', req, undefined);
    if (!response.ok && response.status !== 401) this.logger.warn(`Sylux API answered ${response.status} to the sign-out`);
    return this.localCookies(response);
  }

  forget(req: Request): void {
    const cookie = upstreamCookieHeader(req.headers.cookie);
    if (cookie.length > 0) this.sessions.delete(sha256(cookie));
  }

  async forward(req: Request, res: Response, path: string): Promise<void> {
    const hasBody = !['GET', 'HEAD'].includes(req.method.toUpperCase()) && req.body !== undefined && req.body !== null;
    const mark = req.originalUrl.indexOf('?');
    const search = mark >= 0 ? req.originalUrl.slice(mark) : '';
    const response = await this.call(req.method, path, search, req, hasBody ? JSON.stringify(req.body) : undefined);
    res.status(response.status);
    for (const name of RESPONSE_HEADERS) {
      const value = response.headers.get(name);
      if (value !== null) res.setHeader(name, value);
    }
    const cookies = this.localCookies(response);
    if (cookies.length > 0) res.setHeader('set-cookie', cookies);
    const payload = Buffer.from(await response.arrayBuffer());
    if (payload.length === 0) res.end();
    else res.end(payload);
  }

  private localCookies(response: globalThis.Response): string[] {
    return response.headers
      .getSetCookie()
      .map((raw) => rewriteSetCookie(raw, `/${this.env.apiPrefix}`))
      .filter((entry): entry is string => entry !== null);
  }

  private async call(method: string, path: string, search: string, req: Request, body: string | undefined): Promise<globalThis.Response> {
    const base = this.env.hub.upstreamUrl;
    if (!base) throw new BadGatewayException('A API da Sylux não está configurada neste serviço');
    const target = new URL(`${base}/${VERSION_SEGMENT}/${path.replace(/^\/+/, '')}`);
    if (!target.pathname.startsWith(`${new URL(base).pathname.replace(/\/+$/, '')}/${VERSION_SEGMENT}/`)) {
      throw new BadGatewayException('Rota inválida para a API da Sylux');
    }
    target.search = search;
    const headers = new Headers();
    for (const name of REQUEST_HEADERS) {
      const value = req.headers[name];
      if (typeof value === 'string' && value.length > 0) headers.set(name, value);
    }
    if (body !== undefined && !headers.has('content-type')) headers.set('content-type', 'application/json');
    const cookie = upstreamCookieHeader(req.headers.cookie);
    if (cookie.length > 0) headers.set('cookie', cookie);
    if (typeof req.ip === 'string' && req.ip.length > 0) headers.set('x-forwarded-for', req.ip.replace(/^::ffff:/i, ''));
    try {
      return await fetch(target, {
        method,
        headers,
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(this.env.hub.upstreamTimeoutMs),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.name : 'unknown';
      this.logger.error(`Sylux API unreachable on ${method} /${VERSION_SEGMENT}/${path}: ${reason}`);
      if (reason === 'TimeoutError' || reason === 'AbortError') throw new GatewayTimeoutException('A API da Sylux demorou demais para responder');
      throw new BadGatewayException('A API da Sylux está fora do ar');
    }
  }
}
