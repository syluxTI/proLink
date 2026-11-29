import { Injectable, Logger } from '@nestjs/common';
import type { Platform } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PreviewService, decodeEntities, metaContent } from '../trailers/preview.service.js';

export interface SocialCover {
  url: string;
  type: 'IMAGE' | 'VIDEO';
  source: string;
}

export interface CoverTarget {
  id: string;
  platform: Platform;
  url: string;
  handle: string | null;
  coverUrl: string | null;
  autoCoverAt: Date | null;
}

const STALE_AFTER_MS = 12 * 60 * 60 * 1000;

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const CRAWLER_UA = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';
const HTML_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
const BIG = 3 * 1024 * 1024;
const COVER_TIMEOUT_MS = 12_000;
const NO_FEED: Platform[] = ['WHATSAPP', 'TELEGRAM', 'EMAIL', 'DISCORD'];

const IMAGE_EXTENSION = /\.(jpe?g|png|webp|gif|avif|heic)(\?|#|$)/i;
const VIDEO_EXTENSION = /\.(mp4|webm|mov|m4v)(\?|#|$)/i;

function unescapeJson(value: string): string {
  return value
    .replace(/\\u0026/gi, '&')
    .replace(/\\u002F/gi, '/')
    .replace(/\\u0025/gi, '%')
    .replace(/\\\//g, '/')
    .replace(/\\"/g, '"');
}

function absoluteUrl(candidate: string | null | undefined, base: string): string | null {
  if (!candidate) return null;
  try {
    const url = new URL(unescapeJson(candidate.trim()), base);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const href = url.toString();
    return href.length <= 2048 ? href : null;
  } catch {
    return null;
  }
}

function firstMatch(html: string, patterns: RegExp[]): string | null {
  for (const pattern of patterns) {
    const match = pattern.exec(html);
    if (match?.[1]) return match[1];
  }
  return null;
}

function allMatches(html: string, pattern: RegExp): string[] {
  return Array.from(html.matchAll(pattern))
    .map((match) => match[1])
    .filter((value): value is string => Boolean(value));
}

@Injectable()
export class SocialCoverService {
  private readonly logger = new Logger(SocialCoverService.name);
  private readonly inFlight = new Set<string>();

  constructor(
    private readonly previews: PreviewService,
    private readonly prisma: PrismaService,
  ) {}

  queueMany(links: CoverTarget[]): void {
    for (const link of links) this.queue(link);
  }

  queue(link: CoverTarget): void {
    if (link.coverUrl) return;
    if (link.autoCoverAt && Date.now() - link.autoCoverAt.getTime() < STALE_AFTER_MS) return;
    if (this.inFlight.has(link.id)) return;
    this.inFlight.add(link.id);
    void this.refresh(link).finally(() => this.inFlight.delete(link.id));
  }

  async refresh(link: CoverTarget): Promise<SocialCover | null> {
    const cover = await this.resolve(link.platform, link.url, link.handle);
    await this.prisma.link
      .update({
        where: { id: link.id },
        data: {
          autoCoverUrl: cover?.url ?? null,
          autoCoverType: cover?.type ?? null,
          autoCoverSource: cover?.source ?? null,
          autoCoverAt: new Date(),
        },
      })
      .catch((error: Error) => this.logger.debug(`Could not store cover for ${link.id}: ${error.message}`));
    return cover;
  }

  async resolve(platform: Platform, url: string, handle: string | null): Promise<SocialCover | null> {
    if (!url.startsWith('http')) return null;
    try {
      const cover = await this.byPlatform(platform, url, handle);
      if (cover) return cover;
      if (NO_FEED.includes(platform)) return null;
      return await this.fromOpenGraph(url);
    } catch (error) {
      this.logger.debug(`Social cover failed for ${url}: ${(error as Error).message}`);
      return null;
    }
  }

  private byPlatform(platform: Platform, url: string, handle: string | null): Promise<SocialCover | null> {
    switch (platform) {
      case 'YOUTUBE':
        return this.youtube(url);
      case 'TIKTOK':
        return this.tiktok(url);
      case 'INSTAGRAM':
        return this.instagram(url);
      case 'THREADS':
        return this.threads(url);
      case 'PINTEREST':
        return this.pinterest(url);
      case 'SPOTIFY':
        return this.oembed('https://open.spotify.com/oembed', url, 'spotify:oembed');
      case 'TWITCH':
        return this.twitch(url, handle);
      default:
        return Promise.resolve(null);
    }
  }

  private async html(url: string, userAgent = BROWSER_UA): Promise<string | null> {
    return this.previews.fetchText(url, { accept: HTML_ACCEPT, expect: ['html', 'xml'], userAgent, maxBytes: BIG, timeoutMs: COVER_TIMEOUT_MS });
  }

  private async youtube(url: string): Promise<SocialCover | null> {
    const direct = /(?:youtu\.be\/|[?&]v=|\/shorts\/|\/live\/)([\w-]{11})/.exec(url)?.[1];
    if (direct) return { url: thumbnailFor(direct), type: 'IMAGE', source: 'youtube:video' };

    const page = await this.html(url);
    if (!page) return null;
    const channelId = firstMatch(page, [
      /"channelId":"(UC[\w-]{20,})"/,
      /channel\/(UC[\w-]{20,})/,
      /"externalId":"(UC[\w-]{20,})"/,
    ]);
    if (channelId) {
      const feed = await this.previews.fetchText(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, {
        accept: 'application/atom+xml,application/xml,text/xml',
        expect: ['xml'],
        userAgent: BROWSER_UA,
      });
      const videoId = feed ? /<yt:videoId>([\w-]{11})<\/yt:videoId>/.exec(feed)?.[1] : null;
      if (videoId) return { url: thumbnailFor(videoId), type: 'IMAGE', source: 'youtube:feed' };
    }
    const featured = firstMatch(page, [/"videoId":"([\w-]{11})"/]);
    if (featured) return { url: thumbnailFor(featured), type: 'IMAGE', source: 'youtube:featured' };
    return null;
  }

  private async oembed(endpoint: string, url: string, source: string): Promise<SocialCover | null> {
    const body = await this.previews.fetchText(`${endpoint}?url=${encodeURIComponent(url)}`, {
      accept: 'application/json',
      expect: ['json'],
      userAgent: BROWSER_UA,
      timeoutMs: COVER_TIMEOUT_MS,
    });
    const thumbnail = body ? firstMatch(body, [/"thumbnail_url":"([^"]+)"/]) : null;
    const absolute = absoluteUrl(thumbnail, url);
    return absolute ? { url: absolute, type: 'IMAGE', source } : null;
  }

  private async tiktok(url: string): Promise<SocialCover | null> {
    if (/\/(?:video|photo)\/\d+/.test(url)) {
      const embed = await this.oembed('https://www.tiktok.com/oembed', url, 'tiktok:oembed');
      if (embed) return embed;
    }
    const page = await this.html(url);
    if (page) {
      const covers = allMatches(page, /"(?:originCover|dynamicCover|cover)":"(https:[^"]+)"/g);
      for (const candidate of covers) {
        const absolute = absoluteUrl(candidate, url);
        if (absolute) return { url: absolute, type: 'IMAGE', source: 'tiktok:item' };
      }
      const play = absoluteUrl(firstMatch(page, [/"playAddr":"(https:[^"]+)"/]), url);
      if (play) return { url: play, type: 'VIDEO', source: 'tiktok:play' };
    }
    const crawled = await this.html(url, CRAWLER_UA);
    const avatar = crawled ? absoluteUrl(metaContent(crawled, ['og:image', 'twitter:image']), url) : null;
    return avatar ? { url: avatar, type: 'IMAGE', source: 'tiktok:profile' } : null;
  }

  private async instagram(url: string): Promise<SocialCover | null> {
    const page = await this.html(url, CRAWLER_UA);
    if (!page) return null;
    const post = absoluteUrl(pickTimelineMedia(page), url);
    if (post) return { url: post, type: 'IMAGE', source: 'instagram:post' };
    const legacy = absoluteUrl(firstMatch(page, [/"display_url":"(https:[^"]+)"/, /"thumbnail_src":"(https:[^"]+)"/]), url);
    if (legacy) return { url: legacy, type: 'IMAGE', source: 'instagram:media' };
    const avatar = absoluteUrl(metaContent(page, ['og:image', 'twitter:image']), url);
    return avatar ? { url: avatar, type: 'IMAGE', source: 'instagram:profile' } : null;
  }

  private async threads(url: string): Promise<SocialCover | null> {
    const page = await this.html(url, CRAWLER_UA);
    if (!page) return null;
    const candidate = firstMatch(page, [/"image_versions2":[\s\S]{0,2000}?"url":"(https:[^"]+)"/, /"thumbnail_url":"(https:[^"]+)"/]);
    const absolute = absoluteUrl(candidate, url);
    return absolute ? { url: absolute, type: 'IMAGE', source: 'threads:media' } : null;
  }

  private async pinterest(url: string): Promise<SocialCover | null> {
    const page = await this.html(url);
    if (!page) return null;
    const candidate = firstMatch(page, [/"images":\{[\s\S]{0,600}?"url":"(https:[^"]+)"/, /"image_large_url":"(https:[^"]+)"/]);
    const absolute = absoluteUrl(candidate, url);
    return absolute ? { url: absolute, type: 'IMAGE', source: 'pinterest:pin' } : null;
  }

  private async twitch(url: string, handle: string | null): Promise<SocialCover | null> {
    const login = (handle ?? /twitch\.tv\/([\w_]{2,40})/i.exec(url)?.[1] ?? '').replace(/^@/, '').toLowerCase();
    if (!login) return null;
    const preview = `https://static-cdn.jtvnw.net/previews-ttv/live_user_${login}-640x360.jpg`;
    const live = await this.html(url);
    if (live && /"isLiveBroadcast":true|"type":"live"/.test(live)) return { url: preview, type: 'IMAGE', source: 'twitch:live' };
    return null;
  }

  private async fromOpenGraph(url: string): Promise<SocialCover | null> {
    for (const userAgent of [BROWSER_UA, CRAWLER_UA]) {
      const page = await this.html(url, userAgent);
      if (!page) continue;
      const video = absoluteUrl(metaContent(page, ['og:video:secure_url', 'og:video:url', 'og:video']), url);
      if (video && VIDEO_EXTENSION.test(video)) return { url: video, type: 'VIDEO', source: 'og:video' };
      const image = absoluteUrl(metaContent(page, ['og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image']), url);
      if (image) return { url: image, type: IMAGE_EXTENSION.test(image) || !VIDEO_EXTENSION.test(image) ? 'IMAGE' : 'VIDEO', source: 'og:image' };
      const inline = absoluteUrl(firstMatch(page, [/<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i]), url);
      if (inline) return { url: decodeEntities(inline), type: 'IMAGE', source: 'link:image_src' };
    }
    return null;
  }
}

function pickTimelineMedia(html: string): string | null {
  const nodes = html.split('"__typename":"XIGPolaris').slice(1);
  if (nodes.length === 0) return null;
  const pinned = nodes.find((node) => /^[\s\S]{0,800}?"is_timeline_pinned":true/.test(node));
  const target = pinned ?? nodes[0];
  if (!target) return null;
  return firstMatch(target, [/"image_versions2":\{"candidates":\[\{[^}]*?"url":"([^"]+)"/, /"thumbnail_src":"([^"]+)"/]);
}

function thumbnailFor(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}
