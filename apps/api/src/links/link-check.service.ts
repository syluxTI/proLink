import { Injectable, Logger } from '@nestjs/common';
import type { Platform } from '../generated/prisma/enums.js';
import { SocialProfileService } from '../social/social-profile.service.js';
import { isVerifiable, resolveLink } from './platforms.js';

export type LinkCheckStatus = 'FOUND' | 'NOT_FOUND' | 'UNREACHABLE';

export interface LinkCheckInput {
  platform: Platform;
  handle?: string;
  url?: string;
}

export interface LinkCheckResult {
  exists: boolean;
  status: LinkCheckStatus;
  url: string | null;
  handle: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

interface Verdict {
  status: LinkCheckStatus;
  displayName?: string | null;
  avatarUrl?: string | null;
}

interface Payload<T> {
  status: number;
  data: T | null;
}

interface OembedPayload {
  title?: string | null;
  author_name?: string | null;
  thumbnail_url?: string | null;
  code?: number | null;
}

interface GithubPayload {
  login?: string | null;
  name?: string | null;
  avatar_url?: string | null;
}

interface RedditPayload {
  error?: number | null;
  kind?: string | null;
  data?: Record<string, unknown> | null;
}

interface BlueskyPayload {
  did?: string | null;
}

interface InstagramPayload {
  data?: {
    user?: {
      full_name?: string | null;
      username?: string | null;
      profile_pic_url_hd?: string | null;
      profile_pic_url?: string | null;
    } | null;
  } | null;
}

const API_TIMEOUT_MS = 6000;
const HTML_TIMEOUT_MS = 7000;
const MAX_BYTES = 300 * 1024;
const MAX_NAME = 80;
const MAX_URL = 2048;
const IG_APP_ID = '936619743392459';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const HTML_ACCEPT = 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8';
const JSON_ACCEPT = 'application/json';

const HTML_HEADERS: Record<string, string> = {
  'user-agent': BROWSER_UA,
  accept: HTML_ACCEPT,
  'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8',
};

const JSON_HEADERS: Record<string, string> = {
  'user-agent': BROWSER_UA,
  accept: JSON_ACCEPT,
  'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8',
};

const UNVERIFIABLE: ReadonlySet<Platform> = new Set<Platform>(['EMAIL', 'WHATSAPP']);

const MISSING_MARKERS = [
  'page not found',
  'pagina nao encontrada',
  'pagina no encontrada',
  'pagina nao existe',
  'this page isn',
  'esta pagina nao esta disponivel',
  'esta pagina no esta disponible',
  'user not found',
  'usuario nao encontrado',
  'usuario no encontrado',
  'profile not found',
  'perfil nao encontrado',
  'perfil no encontrado',
  'account not found',
  'conta nao encontrada',
  'cuenta no encontrada',
  'esta conta nao existe',
  'this account doesn',
  'o usuario nao existe',
  'el usuario no existe',
  'no se encontro',
  'nao foi possivel encontrar',
  'deleted or does not exist',
  'channel does not exist',
  'nao esta disponivel',
  'no esta disponible',
  'conteudo indisponivel',
  'conteudo nao disponivel',
  'contenido no disponible',
];

const ERROR_TITLE_MARKERS = [
  '404',
  'not found',
  'nao encontrad',
  'no encontrad',
  'nao existe',
  'does not exist',
  'indisponivel',
  'no disponible',
];

const SOFT_TITLE_MARKERS = ['erro', 'error'];

function flatten(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

function titleOf(text: string): string {
  return /<title[^>]*>([\s\S]{0,300}?)<\/title>/.exec(text)?.[1] ?? '';
}

function ogTitleOf(text: string): string {
  const direct = /<meta[^>]+property=["']?og:title["']?[^>]*content=["']([^"']{0,300})["']/.exec(text)?.[1];
  if (direct) return direct;
  return /<meta[^>]+content=["']([^"']{0,300})["'][^>]*property=["']?og:title["']?/.exec(text)?.[1] ?? '';
}

export function looksMissing(html: string): boolean {
  if (!html) return false;
  const text = flatten(html);
  if (MISSING_MARKERS.some((marker) => text.includes(marker))) return true;

  const headings = [titleOf(text), ogTitleOf(text)];
  if (headings.some((heading) => ERROR_TITLE_MARKERS.some((marker) => heading.includes(marker)))) return true;

  const noindex =
    /<meta[^>]+name=["']?robots["']?[^>]+content=["'][^"']*noindex/.test(text) ||
    /<meta[^>]+content=["'][^"']*noindex[^"']*["'][^>]+name=["']?robots["']?/.test(text);
  if (!noindex) return false;
  return headings.some((heading) => SOFT_TITLE_MARKERS.some((marker) => heading.includes(marker)));
}

function miss(status: LinkCheckStatus, url: string | null, handle: string | null): LinkCheckResult {
  return { exists: false, status, url, handle, displayName: null, avatarUrl: null };
}

function trim(value: string | null | undefined): string | null {
  if (!value) return null;
  const text = String(value).replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, MAX_NAME) : null;
}

function picture(value: string | null | undefined): string | null {
  if (!value) return null;
  const candidate = String(value).trim();
  if (!/^https?:\/\//i.test(candidate) || candidate.length > MAX_URL) return null;
  return candidate;
}

function pathOf(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname);
  } catch {
    return '';
  }
}

function handleFromUrl(url: string): string | null {
  const first = pathOf(url).split('/').filter(Boolean)[0];
  if (!first) return null;
  const candidate = first.replace(/^@/, '').trim();
  return candidate && candidate.length <= 64 ? candidate : null;
}

@Injectable()
export class LinkCheckService {
  private readonly logger = new Logger(LinkCheckService.name);

  constructor(private readonly profiles: SocialProfileService) {}

  async check(input: LinkCheckInput): Promise<LinkCheckResult> {
    let url: string;
    let handle: string | null;
    try {
      const resolved = resolveLink(input.platform, { url: input.url, handle: input.handle });
      url = resolved.url;
      handle = resolved.handle;
    } catch (error) {
      this.logger.debug(`Handle recusado para ${input.platform}: ${(error as Error).message}`);
      return miss('NOT_FOUND', null, null);
    }

    if (UNVERIFIABLE.has(input.platform) || !isVerifiable(input.platform) || !/^https?:\/\//i.test(url)) {
      return { exists: true, status: 'FOUND', url, handle, displayName: null, avatarUrl: null };
    }

    const probed = handle ?? handleFromUrl(url);
    const verdict = await this.verify(input.platform, url, probed);
    if (verdict.status !== 'FOUND') return miss(verdict.status, url, handle);

    return {
      exists: true,
      status: 'FOUND',
      url,
      handle,
      displayName: verdict.displayName ?? null,
      avatarUrl: verdict.avatarUrl ?? null,
    };
  }

  private verify(platform: Platform, url: string, handle: string | null): Promise<Verdict> {
    switch (platform) {
      case 'TIKTOK':
        return this.tiktok(url);
      case 'YOUTUBE':
        return this.youtube(url);
      case 'X':
        return handle ? this.x(handle) : this.htmlProbe(url);
      case 'GITHUB':
        return handle ? this.github(handle) : this.htmlProbe(url);
      case 'REDDIT':
        return this.reddit(url, handle);
      case 'BLUESKY':
        return this.bluesky(url, handle);
      case 'INSTAGRAM':
        return handle ? this.instagram(handle) : this.htmlProbe(url);
      case 'TELEGRAM':
        return this.telegram(url);
      default:
        return this.htmlProbe(url);
    }
  }

  private async tiktok(url: string): Promise<Verdict> {
    const endpoint = `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`;
    const payload = await this.json<OembedPayload>(endpoint, API_TIMEOUT_MS);
    if (!payload) return { status: 'UNREACHABLE' };
    if (payload.status === 400 || payload.status === 404) return this.absent(endpoint, payload.status);
    if (payload.status < 200 || payload.status > 299) return this.blocked(endpoint, payload.status);

    const data = payload.data;
    if (!data) return { status: 'UNREACHABLE' };
    if (data.code === 400) return this.absent(endpoint, 400);
    if (!data.title && !data.author_name) return { status: 'UNREACHABLE' };
    return { status: 'FOUND', displayName: trim(data.author_name), avatarUrl: picture(data.thumbnail_url) };
  }

  private async youtube(url: string): Promise<Verdict> {
    if (!/\/watch|\/shorts\/|\/playlist|youtu\.be\//i.test(url)) return this.htmlProbe(url);
    const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
    const payload = await this.json<OembedPayload>(endpoint, API_TIMEOUT_MS);
    if (!payload) return { status: 'UNREACHABLE' };
    if (payload.status === 400 || payload.status === 404) return this.absent(endpoint, payload.status);
    if (payload.status < 200 || payload.status > 299) return this.blocked(endpoint, payload.status);
    const data = payload.data;
    if (!data?.title && !data?.author_name) return { status: 'UNREACHABLE' };
    return { status: 'FOUND', displayName: trim(data?.author_name), avatarUrl: null };
  }

  private async x(handle: string): Promise<Verdict> {
    const profile = `https://twitter.com/${encodeURIComponent(handle)}`;
    const endpoint = `https://publish.twitter.com/oembed?url=${encodeURIComponent(profile)}`;
    const payload = await this.json<OembedPayload>(endpoint, API_TIMEOUT_MS);
    if (!payload) return { status: 'UNREACHABLE' };
    if (payload.status === 404 || payload.status === 410) return this.absent(endpoint, payload.status);
    if (payload.status < 200 || payload.status > 299) return this.blocked(endpoint, payload.status);
    if (!payload.data) return { status: 'UNREACHABLE' };
    return { status: 'FOUND' };
  }

  private async github(handle: string): Promise<Verdict> {
    const endpoint = `https://api.github.com/users/${encodeURIComponent(handle)}`;
    const payload = await this.json<GithubPayload>(endpoint, API_TIMEOUT_MS, {
      accept: 'application/vnd.github+json',
    });
    if (!payload) return { status: 'UNREACHABLE' };
    if (payload.status === 404) return this.absent(endpoint, payload.status);
    if (payload.status < 200 || payload.status > 299) return this.blocked(endpoint, payload.status);
    const user = payload.data;
    if (!user?.login && !user?.name && !user?.avatar_url) return { status: 'UNREACHABLE' };
    return { status: 'FOUND', displayName: trim(user?.name), avatarUrl: picture(user?.avatar_url) };
  }

  private async reddit(url: string, handle: string | null): Promise<Verdict> {
    const path = pathOf(url);
    const sub = /^\/r\/([^/]+)/.exec(path)?.[1] ?? null;
    const user = /^\/(?:user|u)\/([^/]+)/.exec(path)?.[1] ?? handle;
    const target = sub ? `r/${encodeURIComponent(sub)}` : user ? `user/${encodeURIComponent(user)}` : null;
    if (!target) return this.htmlProbe(url);

    const endpoint = `https://www.reddit.com/${target}/about.json`;
    const payload = await this.json<RedditPayload>(endpoint, API_TIMEOUT_MS);
    if (!payload) return { status: 'UNREACHABLE' };
    if (payload.status === 404 || payload.status === 410) return this.absent(endpoint, payload.status);
    if (payload.status < 200 || payload.status > 299) return this.blocked(endpoint, payload.status);
    if (payload.data?.error === 404) return this.absent(endpoint, 404);
    if (!payload.data?.data) return { status: 'UNREACHABLE' };
    return { status: 'FOUND' };
  }

  private async bluesky(url: string, handle: string | null): Promise<Verdict> {
    const fromUrl = /^\/profile\/([^/]+)/.exec(pathOf(url))?.[1] ?? null;
    const raw = fromUrl ?? handle;
    if (!raw) return this.htmlProbe(url);
    const target = raw.includes('.') ? raw : `${raw}.bsky.social`;
    const endpoint = `https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(target)}`;

    const payload = await this.json<BlueskyPayload>(endpoint, API_TIMEOUT_MS);
    if (!payload) return { status: 'UNREACHABLE' };
    if (payload.status === 400 || payload.status === 404) return this.absent(endpoint, payload.status);
    if (payload.status < 200 || payload.status > 299) return this.blocked(endpoint, payload.status);
    if (!payload.data?.did) return { status: 'UNREACHABLE' };
    return { status: 'FOUND' };
  }

  private async instagram(handle: string): Promise<Verdict> {
    const endpoint = `https://i.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(handle)}`;
    const payload = await this.json<InstagramPayload>(endpoint, API_TIMEOUT_MS, {
      'x-ig-app-id': IG_APP_ID,
      referer: 'https://www.instagram.com/',
    });
    if (!payload) return { status: 'UNREACHABLE' };
    if (payload.status === 404) return this.absent(endpoint, payload.status);
    if (payload.status < 200 || payload.status > 299) return this.blocked(endpoint, payload.status);
    if (!payload.data) return { status: 'UNREACHABLE' };

    const user = payload.data.data?.user;
    if (!user) return this.absent(endpoint, payload.status);
    return {
      status: 'FOUND',
      displayName: trim(user.full_name),
      avatarUrl: picture(user.profile_pic_url_hd ?? user.profile_pic_url),
    };
  }

  private async telegram(url: string): Promise<Verdict> {
    const response = await this.send(url, HTML_TIMEOUT_MS, HTML_HEADERS);
    if (!response) return { status: 'UNREACHABLE' };
    if (response.status === 404 || response.status === 410) return this.absent(url, response.status);
    if (response.status < 200 || response.status > 299) return this.blocked(url, response.status);

    const html = await this.readCapped(response);
    if (!html.includes('tgme_page_title')) return this.absent(url, response.status);
    return { status: 'FOUND' };
  }

  private async htmlProbe(url: string): Promise<Verdict> {
    const response = await this.send(url, HTML_TIMEOUT_MS, HTML_HEADERS);
    if (!response) return { status: 'UNREACHABLE' };
    if (response.status === 404 || response.status === 410) return this.absent(url, response.status);
    if (response.status < 200 || response.status > 299) return this.blocked(url, response.status);

    const html = await this.readCapped(response);
    if (looksMissing(html)) {
      this.logger.debug(`Soft 404 detectado em ${url}`);
      return { status: 'NOT_FOUND' };
    }
    return { status: 'FOUND' };
  }

  private absent(target: string, status: number): Verdict {
    this.logger.debug(`Perfil ausente (${status}) em ${target}`);
    return { status: 'NOT_FOUND' };
  }

  private blocked(target: string, status: number): Verdict {
    this.logger.warn(`Verificacao bloqueada (${status}) em ${target}`);
    return { status: 'UNREACHABLE' };
  }

  private async send(url: string, timeoutMs: number, headers: Record<string, string>): Promise<Response | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { method: 'GET', redirect: 'follow', signal: controller.signal, headers });
    } catch (error) {
      this.logger.warn(`Verificacao falhou em ${url}: ${(error as Error).message}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private async json<T>(url: string, timeoutMs: number, extra?: Record<string, string>): Promise<Payload<T> | null> {
    const response = await this.send(url, timeoutMs, { ...JSON_HEADERS, ...extra });
    if (!response) return null;
    const body = await this.readCapped(response);
    let data: T | null = null;
    try {
      data = body ? (JSON.parse(body) as T) : null;
    } catch {
      data = null;
    }
    return { status: response.status, data };
  }

  private async readCapped(response: Response): Promise<string> {
    try {
      const reader = response.body?.getReader?.();
      if (!reader) {
        const body = await response.text();
        return body.slice(0, MAX_BYTES);
      }
      const decoder = new TextDecoder('utf-8');
      let received = 0;
      let text = '';
      try {
        while (received < MAX_BYTES) {
          const { done, value } = await reader.read();
          if (done || !value) break;
          received += value.byteLength;
          text += decoder.decode(value, { stream: true });
        }
        text += decoder.decode();
      } finally {
        await reader.cancel().catch(() => undefined);
      }
      return text;
    } catch (error) {
      this.logger.warn(`Leitura interrompida: ${(error as Error).message}`);
      return '';
    }
  }
}
