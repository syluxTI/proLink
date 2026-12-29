import { Injectable, Logger } from '@nestjs/common';
import type { Platform } from '../generated/prisma/enums.js';
import { SocialProfileService } from '../social/social-profile.service.js';
import { resolveLink } from './platforms.js';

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

const TIMEOUT_MS = 8000;
const MAX_BYTES = 400 * 1024;
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const HTML_ACCEPT = 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8';

const UNVERIFIABLE: ReadonlySet<Platform> = new Set<Platform>(['EMAIL', 'WHATSAPP']);

const MISSING_MARKERS = [
  'page not found',
  'pagina nao encontrada',
  'pagina nao existe',
  'sorry, this page isn',
  'user not found',
  'profile not found',
  'channel does not exist',
  'account not found',
  'esta conta nao existe',
  'this account doesn',
  'nao esta disponivel',
  'conteudo indisponivel',
];

const ERROR_TITLES = ['404', '410', 'not found', 'nao encontrad', 'indisponivel', 'erro', 'error'];

function flatten(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

export function looksMissing(html: string): boolean {
  if (!html) return false;
  const text = flatten(html);
  if (MISSING_MARKERS.some((marker) => text.includes(marker))) return true;
  const noindex =
    /<meta[^>]+name=["']?robots["']?[^>]+content=["'][^"']*noindex/.test(text) ||
    /<meta[^>]+content=["'][^"']*noindex[^"']*["'][^>]+name=["']?robots["']?/.test(text);
  if (!noindex) return false;
  const title = /<title[^>]*>([\s\S]{0,300}?)<\/title>/.exec(text)?.[1] ?? '';
  return ERROR_TITLES.some((marker) => title.includes(marker));
}

function miss(status: LinkCheckStatus, url: string | null, handle: string | null): LinkCheckResult {
  return { exists: false, status, url, handle, displayName: null, avatarUrl: null };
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

    if (UNVERIFIABLE.has(input.platform) || !/^https?:\/\//i.test(url)) {
      return { exists: true, status: 'FOUND', url, handle, displayName: null, avatarUrl: null };
    }

    const status = await this.probe(url);
    if (status !== 'FOUND') return miss(status, url, handle);

    const profile = await this.enrich(input.platform, url, handle);
    return {
      exists: true,
      status: 'FOUND',
      url,
      handle,
      displayName: profile?.displayName ?? null,
      avatarUrl: profile?.avatarUrl ?? null,
    };
  }

  private async probe(url: string): Promise<LinkCheckStatus> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'user-agent': BROWSER_UA,
          accept: HTML_ACCEPT,
          'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8',
        },
      });

      const status = response.status;
      if (status === 404 || status === 410) {
        this.logger.debug(`Perfil ausente (${status}) em ${url}`);
        return 'NOT_FOUND';
      }
      if (status === 403 || status === 429 || status >= 500) {
        this.logger.warn(`Verificacao bloqueada (${status}) em ${url}`);
        return 'UNREACHABLE';
      }
      if (status < 200 || status > 299) {
        this.logger.warn(`Resposta inesperada (${status}) em ${url}`);
        return 'UNREACHABLE';
      }

      const html = await this.readCapped(response);
      if (looksMissing(html)) {
        this.logger.debug(`Soft 404 detectado em ${url}`);
        return 'NOT_FOUND';
      }
      return 'FOUND';
    } catch (error) {
      this.logger.warn(`Verificacao falhou em ${url}: ${(error as Error).message}`);
      return 'UNREACHABLE';
    } finally {
      clearTimeout(timer);
    }
  }

  private async readCapped(response: Response): Promise<string> {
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
  }

  private async enrich(platform: Platform, url: string, handle: string | null) {
    try {
      return await this.profiles.fetch(platform, url, handle);
    } catch (error) {
      this.logger.debug(`Perfil social nao enriqueceu ${url}: ${(error as Error).message}`);
      return null;
    }
  }
}
