import { Injectable, Logger } from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export interface LinkPreview {
  title: string | null;
  description: string | null;
  image: string | null;
  siteName: string | null;
  fetchedAt: string;
}

const MAX_BYTES = 512 * 1024;
const TIMEOUT_MS = 6000;
const MAX_REDIRECTS = 3;

function isPrivateAddress(address: string): boolean {
  if (isIP(address) === 4) {
    const [a, b] = address.split('.').map(Number) as [number, number];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  const lower = address.toLowerCase();
  return lower === '::1' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80') || lower.startsWith('::ffff:');
}

export function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .trim();
}

export function metaContent(html: string, keys: string[]): string | null {
  for (const key of keys) {
    const patterns = [
      new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`, 'i'),
      new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`, 'i'),
    ];
    for (const pattern of patterns) {
      const match = html.match(pattern);
      if (match?.[1]) return decodeEntities(match[1]).slice(0, 300);
    }
  }
  return null;
}

@Injectable()
export class PreviewService {
  private readonly logger = new Logger(PreviewService.name);

  async fetchPreview(rawUrl: string): Promise<LinkPreview | null> {
    if (!rawUrl.startsWith('http')) return null;
    try {
      const html = await this.fetchHtml(rawUrl);
      if (!html) return null;
      const titleTag = html.match(/<title[^>]*>([^<]{1,200})<\/title>/i)?.[1];
      const title = metaContent(html, ['og:title', 'twitter:title']) ?? (titleTag ? decodeEntities(titleTag) : null);
      const description = metaContent(html, ['og:description', 'twitter:description', 'description']);
      const image = this.safeImage(metaContent(html, ['og:image', 'og:image:url', 'twitter:image']), rawUrl);
      const siteName = metaContent(html, ['og:site_name']);
      if (!title && !description && !image) return null;
      return { title, description, image, siteName, fetchedAt: new Date().toISOString() };
    } catch (error) {
      this.logger.debug(`Preview failed for ${rawUrl}: ${(error as Error).message}`);
      return null;
    }
  }

  async fetchPageText(rawUrl: string): Promise<string | null> {
    try {
      const html = await this.fetchHtml(rawUrl);
      if (!html) return null;
      const headings = Array.from(html.matchAll(/<h[1-3][^>]*>([\s\S]{1,160}?)<\/h[1-3]>/gi))
        .map((m) => decodeEntities(m[1]!.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .slice(0, 8);
      const body = html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
        .replace(/<[^>]+>/g, ' ');
      const text = decodeEntities(body).replace(/\s+/g, ' ').trim().slice(0, 1800);
      const parts = [headings.length ? `Títulos: ${headings.join(' | ')}` : null, text ? `Texto visível: ${text}` : null].filter(Boolean);
      return parts.length ? parts.join('\n') : null;
    } catch {
      return null;
    }
  }

  private safeImage(candidate: string | null, base: string): string | null {
    if (!candidate) return null;
    try {
      const url = new URL(candidate, base);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
      return url.toString().slice(0, 2048);
    } catch {
      return null;
    }
  }

  private async assertPublicHost(url: URL): Promise<void> {
    const host = url.hostname;
    if (isIP(host)) {
      if (isPrivateAddress(host)) throw new Error('private address');
      return;
    }
    const records = await lookup(host, { all: true });
    if (records.length === 0 || records.some((r) => isPrivateAddress(r.address))) {
      throw new Error('host resolves to a private address');
    }
  }

  private fetchHtml(rawUrl: string): Promise<string | null> {
    return this.fetchText(rawUrl, { accept: 'text/html,application/xhtml+xml', expect: ['html'] });
  }

  async fetchText(rawUrl: string, options: { accept: string; expect: string[]; userAgent?: string; maxBytes?: number; timeoutMs?: number }): Promise<string | null> {
    const limit = options.maxBytes ?? MAX_BYTES;
    const timeout = options.timeoutMs ?? TIMEOUT_MS;
    let current = new URL(rawUrl);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await this.assertPublicHost(current);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      try {
        const response = await fetch(current, {
          redirect: 'manual',
          signal: controller.signal,
          headers: {
            'user-agent': options.userAgent ?? 'Mozilla/5.0 (compatible; LoopGateBot/1.0; +https://loopgate.app)',
            accept: options.accept,
            'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8',
          },
        });
        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get('location');
          if (!location) return null;
          current = new URL(location, current);
          continue;
        }
        if (!response.ok) return null;
        const type = response.headers.get('content-type') ?? '';
        if (!options.expect.some((fragment) => type.includes(fragment))) return null;
        const reader = response.body?.getReader();
        if (!reader) return null;
        const chunks: Uint8Array[] = [];
        let received = 0;
        while (received < limit) {
          const { done, value } = await reader.read();
          if (done || !value) break;
          chunks.push(value);
          received += value.byteLength;
        }
        await reader.cancel().catch(() => undefined);
        return new TextDecoder('utf-8', { fatal: false }).decode(Buffer.concat(chunks));
      } finally {
        clearTimeout(timer);
      }
    }
    return null;
  }
}
