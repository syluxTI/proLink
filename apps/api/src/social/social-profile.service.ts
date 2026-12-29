import { Injectable, Logger } from '@nestjs/common';
import type { Platform } from '../generated/prisma/enums.js';
import { PreviewService, decodeEntities, metaContent } from '../trailers/preview.service.js';
import { AvatarPaletteService } from './avatar-palette.service.js';
import { emptySocialProfile, formatCount } from './social-profile.types.js';
import type { SocialPostSnapshot, SocialProfileData } from './social-profile.types.js';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const CRAWLER_UA = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';
const HTML_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
const JSON_ACCEPT = 'application/json';
const BIG = 3 * 1024 * 1024;
const PROFILE_TIMEOUT_MS = 9000;
const IG_APP_ID = '936619743392459';

const MAX_BIO = 400;
const MAX_NAME = 80;
const MAX_CATEGORY = 60;
const MAX_CAPTION = 300;
const MAX_LINKS = 4;
const MAX_LINK_LENGTH = 300;

const SUFFIX_MULTIPLIER: Record<string, number> = {
  k: 1_000,
  mil: 1_000,
  m: 1_000_000,
  mi: 1_000_000,
  mm: 1_000_000,
  milhao: 1_000_000,
  milhoes: 1_000_000,
  b: 1_000_000_000,
  bi: 1_000_000_000,
};

const NUMBER_TOKEN = String.raw`(\d[\d.,\s]*?(?:\s*(?:milh[oõ]es|milh[aã]o|mil|mi|mm|bi|k|b|m)(?![\p{L}]))?)`;

function countPattern(labels: string[]): RegExp {
  return new RegExp(`${NUMBER_TOKEN}\\s*(?:${labels.join('|')})(?![\\p{L}])`, 'iu');
}

const FOLLOWERS_PATTERN = countPattern(['followers?', 'seguidores?', 'inscritos?', 'subscribers?', 'fans?']);
const FOLLOWING_PATTERN = countPattern(['following', 'seguindo', 'a seguir']);
const POSTS_PATTERN = countPattern([
  'posts?',
  'publicaç[aã]o',
  'publicaç[oõ]es',
  'publicacoes?',
  'v[íi]deos?',
  'videos?',
]);

function stripAccents(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function digitsToNumber(raw: string): number | null {
  const groups = raw.split(/[.,]/);
  if (groups.length === 1) {
    const single = Number(groups[0]);
    return Number.isFinite(single) ? single : null;
  }
  const head = groups[0] ?? '';
  const tail = groups.slice(1);
  if (/^\d{1,3}$/.test(head) && tail.every((group) => /^\d{3}$/.test(group))) {
    const joined = Number(groups.join(''));
    return Number.isFinite(joined) ? joined : null;
  }
  if (groups.length === 2 && /^\d+$/.test(head) && /^\d{1,3}$/.test(tail[0] ?? '')) {
    const decimal = Number(`${head}.${tail[0]}`);
    return Number.isFinite(decimal) ? decimal : null;
  }
  const fallback = Number(groups.join(''));
  return Number.isFinite(fallback) ? fallback : null;
}

export function parseSocialCount(raw: string | number | null | undefined): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : null;
  if (!raw) return null;
  const text = stripAccents(raw).toLowerCase().replace(/\u00a0/g, ' ').trim();
  const match = /(\d[\d.,]*(?:\s*\d{3})*)\s*(mil|milhoes|milhao|mi|mm|bi|k|b|m)?(?![\p{L}\d])/u.exec(text);
  if (!match?.[1]) return null;
  const base = digitsToNumber(match[1].replace(/\s/g, ''));
  if (base === null) return null;
  const multiplier = match[2] ? (SUFFIX_MULTIPLIER[match[2]] ?? 1) : 1;
  const value = Math.round(base * multiplier);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

export function normalizeBioLinks(values: Array<string | null | undefined>, base?: string): string[] {
  const seen = new Set<string>();
  const links: string[] = [];
  for (const value of values) {
    if (links.length >= MAX_LINKS) break;
    if (!value) continue;
    const candidate = decodeEntities(String(value)).trim();
    if (!candidate || /\s/.test(candidate)) continue;
    if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(candidate) && !/^https?:\/\//i.test(candidate)) continue;
    let href: string;
    try {
      const parsed = new URL(/^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`, base);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      if (!parsed.hostname.includes('.')) continue;
      href = parsed.toString();
    } catch {
      continue;
    }
    if (href.length > MAX_LINK_LENGTH) continue;
    const key = href.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    links.push(href);
  }
  return links;
}

export function countsFromText(text: string | null | undefined): {
  followers: number | null;
  following: number | null;
  posts: number | null;
} {
  if (!text) return { followers: null, following: null, posts: null };
  const normalized = text.replace(/\u00a0/g, ' ');
  return {
    followers: parseSocialCount(FOLLOWERS_PATTERN.exec(normalized)?.[1] ?? null),
    following: parseSocialCount(FOLLOWING_PATTERN.exec(normalized)?.[1] ?? null),
    posts: parseSocialCount(POSTS_PATTERN.exec(normalized)?.[1] ?? null),
  };
}

function clean(value: string | null | undefined, limit: number): string | null {
  if (!value) return null;
  const text = decodeEntities(String(value)).replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, limit) : null;
}

function multiline(value: string | null | undefined, limit: number): string | null {
  if (!value) return null;
  const text = decodeEntities(String(value))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text ? text.slice(0, limit) : null;
}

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
    const url = new URL(unescapeJson(String(candidate).trim()), base);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const href = url.toString();
    return href.length <= 2048 ? href : null;
  } catch {
    return null;
  }
}

function handleFromUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    const first = parsed.pathname.split('/').filter(Boolean)[0];
    if (!first) return null;
    const candidate = decodeURIComponent(first).replace(/^@/, '').trim();
    if (!candidate || candidate.length > 60) return null;
    return candidate;
  } catch {
    return null;
  }
}

function gotSomething(profile: SocialProfileData): boolean {
  return Boolean(profile.displayName || profile.avatarUrl || profile.followers !== null || profile.posts !== null);
}

function emptyPost(): SocialPostSnapshot {
  return { caption: null, imageUrl: null, pinned: false, publishedAt: null, stats: null };
}

function isoDate(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  const date = typeof value === 'number' ? new Date(value * 1000) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function jsonTextAfter(html: string, key: string): string | null {
  const pattern = new RegExp(
    `"${key}"\\s*:\\s*(?:\\{[\\s\\S]{0,400}?"(?:simpleText|content|text)"\\s*:\\s*)?"([^"\\\\]{1,120})"`,
  );
  return pattern.exec(html)?.[1] ?? null;
}

interface InstagramNode {
  edge_media_to_caption?: { edges?: Array<{ node?: { text?: string | null } | null } | null> | null } | null;
  display_url?: string | null;
  thumbnail_src?: string | null;
  is_pinned?: boolean | null;
  pinned_for_users?: unknown[] | null;
  taken_at_timestamp?: number | null;
  edge_liked_by?: { count?: number | null } | null;
  edge_media_preview_like?: { count?: number | null } | null;
}

interface InstagramUser {
  full_name?: string | null;
  biography?: string | null;
  profile_pic_url_hd?: string | null;
  profile_pic_url?: string | null;
  edge_followed_by?: { count?: number | null } | null;
  edge_follow?: { count?: number | null } | null;
  edge_owner_to_timeline_media?: {
    count?: number | null;
    edges?: Array<{ node?: InstagramNode | null } | null> | null;
  } | null;
  is_verified?: boolean | null;
  business_category_name?: string | null;
  category_name?: string | null;
  external_url?: string | null;
  bio_links?: Array<{ url?: string | null } | null> | null;
}

interface GithubUser {
  name?: string | null;
  bio?: string | null;
  avatar_url?: string | null;
  followers?: number | null;
  following?: number | null;
  public_repos?: number | null;
  blog?: string | null;
  company?: string | null;
}

interface GithubRepo {
  name?: string | null;
  description?: string | null;
  stargazers_count?: number | null;
  pushed_at?: string | null;
}

interface TiktokUser {
  nickname?: string | null;
  signature?: string | null;
  avatarLarger?: string | null;
  avatarMedium?: string | null;
  verified?: boolean | null;
}

interface TiktokStats {
  followerCount?: number | null;
  followingCount?: number | null;
  videoCount?: number | null;
}

interface TiktokItem {
  desc?: string | null;
  createTime?: number | null;
  video?: { cover?: string | null; dynamicCover?: string | null; originCover?: string | null } | null;
  stats?: { diggCount?: number | null; playCount?: number | null } | null;
}

interface TiktokDetail {
  userInfo?: { user?: TiktokUser | null; stats?: TiktokStats | null } | null;
  itemList?: TiktokItem[] | null;
}

@Injectable()
export class SocialProfileService {
  private readonly logger = new Logger(SocialProfileService.name);

  constructor(
    private readonly previews: PreviewService,
    private readonly palettes: AvatarPaletteService,
  ) {}

  async fetch(platform: Platform, url: string, handle: string | null): Promise<SocialProfileData | null> {
    if (!url.startsWith('http')) return null;
    const profile = emptySocialProfile(platform, url);
    profile.handle = clean(handle, 60)?.replace(/^@/, '') ?? handleFromUrl(url);
    await this.attempt(() => this.collect(profile));
    await this.attempt(() => this.paint(profile));
    profile.fetchedAt = new Date().toISOString();
    return profile;
  }

  private async attempt(run: () => Promise<boolean | void>): Promise<boolean> {
    try {
      return (await run()) !== false;
    } catch (error) {
      this.logger.debug(`Social profile step failed: ${(error as Error).message}`);
      return false;
    }
  }

  private async paint(profile: SocialProfileData): Promise<void> {
    const target = profile.avatarUrl ?? profile.latestPost?.imageUrl ?? null;
    if (!target) return;
    profile.palette = await this.palettes.extract(target);
  }

  private async collect(profile: SocialProfileData): Promise<void> {
    switch (profile.platform) {
      case 'INSTAGRAM':
        if (await this.attempt(() => this.instagramApi(profile))) return;
        if (await this.attempt(() => this.instagramOpenGraph(profile))) return;
        break;
      case 'GITHUB':
        if (await this.attempt(() => this.github(profile))) return;
        break;
      case 'YOUTUBE':
        if (await this.attempt(() => this.youtube(profile))) return;
        break;
      case 'TIKTOK':
        if (await this.attempt(() => this.tiktok(profile))) return;
        break;
      case 'TWITCH':
        if (await this.attempt(() => this.twitch(profile))) return;
        break;
      default:
        break;
    }
    await this.attempt(() => this.openGraph(profile));
  }

  private html(url: string, userAgent = BROWSER_UA): Promise<string | null> {
    return this.previews.fetchText(url, {
      accept: HTML_ACCEPT,
      expect: ['html', 'xml'],
      userAgent,
      maxBytes: BIG,
      timeoutMs: PROFILE_TIMEOUT_MS,
    });
  }

  private async json<T>(url: string, headers?: Record<string, string>): Promise<T | null> {
    const body = await this.previews.fetchText(url, {
      accept: JSON_ACCEPT,
      expect: ['json'],
      userAgent: BROWSER_UA,
      maxBytes: BIG,
      timeoutMs: PROFILE_TIMEOUT_MS,
      headers,
    });
    if (!body) return null;
    try {
      return JSON.parse(body) as T;
    } catch {
      return null;
    }
  }

  private async instagramApi(profile: SocialProfileData): Promise<boolean> {
    const handle = profile.handle;
    if (!handle) return false;
    const payload = await this.json<{ data?: { user?: InstagramUser | null } | null }>(
      `https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(handle)}`,
      { 'x-ig-app-id': IG_APP_ID, accept: JSON_ACCEPT },
    );
    const user = payload?.data?.user;
    if (!user) return false;

    profile.displayName = clean(user.full_name, MAX_NAME);
    profile.bio = multiline(user.biography, MAX_BIO);
    profile.avatarUrl = absoluteUrl(user.profile_pic_url_hd ?? user.profile_pic_url, profile.url);
    profile.followers = parseSocialCount(user.edge_followed_by?.count ?? null);
    profile.following = parseSocialCount(user.edge_follow?.count ?? null);
    profile.posts = parseSocialCount(user.edge_owner_to_timeline_media?.count ?? null);
    profile.verified = Boolean(user.is_verified);
    profile.category = clean(user.business_category_name ?? user.category_name, MAX_CATEGORY);
    profile.bioLinks = normalizeBioLinks(
      [user.external_url, ...(user.bio_links ?? []).map((link) => link?.url)],
      profile.url,
    );

    const node = user.edge_owner_to_timeline_media?.edges?.[0]?.node;
    if (node) {
      const post = emptyPost();
      post.caption = multiline(node.edge_media_to_caption?.edges?.[0]?.node?.text, MAX_CAPTION);
      post.imageUrl = absoluteUrl(node.display_url ?? node.thumbnail_src, profile.url);
      post.pinned = Boolean(node.is_pinned) || (node.pinned_for_users?.length ?? 0) > 0;
      post.publishedAt = isoDate(node.taken_at_timestamp ?? null);
      const likes = parseSocialCount(node.edge_liked_by?.count ?? node.edge_media_preview_like?.count ?? null);
      post.stats = likes !== null ? `${formatCount(likes)} curtidas` : null;
      profile.latestPost = post;
    }

    profile.source = 'instagram:api';
    return gotSomething(profile);
  }

  private async instagramOpenGraph(profile: SocialProfileData): Promise<boolean> {
    const page = await this.html(profile.url, CRAWLER_UA);
    if (!page) return false;
    const description = metaContent(page, ['og:description', 'twitter:description']);
    const counts = countsFromText(description);
    profile.followers = counts.followers;
    profile.following = counts.following;
    profile.posts = counts.posts;
    profile.avatarUrl = absoluteUrl(metaContent(page, ['og:image', 'twitter:image']), profile.url);
    const title = metaContent(page, ['og:title', 'twitter:title']);
    profile.displayName = clean(
      title?.replace(/\s*[|·•]\s*Instagram.*$/i, '').replace(/\s*\(@[^)]+\)\s*$/, ''),
      MAX_NAME,
    );
    const tail = description ? /(?:posts?|publicaç[oõa][eê]?s?)\s*[-:\u2013\u2014]+\s*(.+)$/i.exec(description)?.[1] : null;
    profile.bio = multiline(tail, MAX_BIO);
    profile.source = 'instagram:og';
    return gotSomething(profile);
  }

  private async github(profile: SocialProfileData): Promise<boolean> {
    const handle = profile.handle;
    if (!handle) return false;
    const user = await this.json<GithubUser>(`https://api.github.com/users/${encodeURIComponent(handle)}`, {
      accept: 'application/vnd.github+json',
    });
    if (!user) return false;

    profile.displayName = clean(user.name, MAX_NAME);
    profile.bio = multiline(user.bio, MAX_BIO);
    profile.avatarUrl = absoluteUrl(user.avatar_url, profile.url);
    profile.followers = parseSocialCount(user.followers ?? null);
    profile.following = parseSocialCount(user.following ?? null);
    profile.posts = parseSocialCount(user.public_repos ?? null);
    profile.category = clean(user.company, MAX_CATEGORY);
    profile.bioLinks = normalizeBioLinks([user.blog], profile.url);
    profile.source = 'github:api';

    const repos = await this.json<GithubRepo[]>(
      `https://api.github.com/users/${encodeURIComponent(handle)}/repos?sort=pushed&per_page=1`,
      { accept: 'application/vnd.github+json' },
    );
    const repo = Array.isArray(repos) ? repos[0] : null;
    if (repo?.name) {
      const post = emptyPost();
      const description = clean(repo.description, MAX_CAPTION);
      post.caption = clean(description ? `${repo.name}: ${description}` : repo.name, MAX_CAPTION);
      post.publishedAt = isoDate(repo.pushed_at ?? null);
      const stars = parseSocialCount(repo.stargazers_count ?? null);
      post.stats = stars !== null ? `${formatCount(stars)} estrelas` : null;
      profile.latestPost = post;
    }
    return true;
  }

  private async youtube(profile: SocialProfileData): Promise<boolean> {
    const page = await this.html(profile.url);
    if (!page) return false;

    profile.displayName = clean(metaContent(page, ['og:title', 'twitter:title']), MAX_NAME);
    profile.bio = multiline(metaContent(page, ['og:description', 'twitter:description']), MAX_BIO);
    profile.avatarUrl = absoluteUrl(metaContent(page, ['og:image', 'twitter:image']), profile.url);
    profile.followers = parseSocialCount(jsonTextAfter(page, 'subscriberCountText'));
    profile.posts = parseSocialCount(jsonTextAfter(page, 'videosCountText'));
    profile.verified = /"isVerified"\s*:\s*true/.test(page);
    profile.source = 'youtube:html';

    const channelId =
      /"(?:channelId|externalId)":"(UC[\w-]{20,})"/.exec(page)?.[1] ?? /channel\/(UC[\w-]{20,})/.exec(page)?.[1] ?? null;
    if (channelId) {
      const feed = await this.previews.fetchText(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, {
        accept: 'application/atom+xml,application/xml,text/xml',
        expect: ['xml'],
        userAgent: BROWSER_UA,
        timeoutMs: PROFILE_TIMEOUT_MS,
      });
      const entry = feed?.split('<entry>')[1] ?? null;
      if (entry) {
        const post = emptyPost();
        const videoId = /<yt:videoId>([\w-]{11})<\/yt:videoId>/.exec(entry)?.[1] ?? null;
        post.caption = clean(/<title[^>]*>([\s\S]{1,300}?)<\/title>/.exec(entry)?.[1], MAX_CAPTION);
        post.imageUrl = videoId
          ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
          : absoluteUrl(/<media:thumbnail[^>]+url="([^"]+)"/.exec(entry)?.[1], profile.url);
        post.publishedAt = isoDate(/<published>([^<]+)<\/published>/.exec(entry)?.[1] ?? null);
        const views = parseSocialCount(/<media:statistics[^>]+views="(\d+)"/.exec(entry)?.[1] ?? null);
        post.stats = views !== null ? `${formatCount(views)} visualizações` : null;
        profile.latestPost = post;
        profile.source = 'youtube:feed';
      }
    }

    if (!profile.latestPost) {
      const videoId = /"videoId":"([\w-]{11})"/.exec(page)?.[1] ?? null;
      if (videoId) {
        const post = emptyPost();
        post.imageUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        const at = page.indexOf(videoId);
        post.caption = clean(jsonTextAfter(page.slice(at, at + 1200), 'title'), MAX_CAPTION);
        profile.latestPost = post;
      }
    }
    return gotSomething(profile);
  }

  private async tiktok(profile: SocialProfileData): Promise<boolean> {
    const page = await this.html(profile.url);
    if (page && this.tiktokFromJson(profile, page)) return true;
    if (page && this.tiktokFromPatterns(profile, page)) return true;

    const crawled = await this.html(profile.url, CRAWLER_UA);
    if (!crawled) return false;
    const description = metaContent(crawled, ['og:description', 'twitter:description']);
    const counts = countsFromText(description);
    profile.followers = counts.followers;
    profile.following = counts.following;
    profile.posts = counts.posts;
    profile.avatarUrl = absoluteUrl(metaContent(crawled, ['og:image', 'twitter:image']), profile.url);
    profile.displayName = clean(metaContent(crawled, ['og:title'])?.replace(/\s*\(@[^)]+\)\s*$/, ''), MAX_NAME);
    profile.bio = multiline(description, MAX_BIO);
    profile.source = 'tiktok:og';
    return gotSomething(profile);
  }

  private tiktokFromJson(profile: SocialProfileData, page: string): boolean {
    const raw = /<script[^>]+id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/.exec(page)?.[1];
    if (!raw) return false;
    let detail: TiktokDetail | null = null;
    try {
      const parsed = JSON.parse(raw) as { __DEFAULT_SCOPE__?: Record<string, unknown> | null };
      detail = (parsed.__DEFAULT_SCOPE__?.['webapp.user-detail'] as TiktokDetail | undefined) ?? null;
    } catch {
      return false;
    }
    const user = detail?.userInfo?.user;
    const stats = detail?.userInfo?.stats;
    if (!user && !stats) return false;

    profile.displayName = clean(user?.nickname, MAX_NAME);
    profile.bio = multiline(user?.signature, MAX_BIO);
    profile.avatarUrl = absoluteUrl(user?.avatarLarger ?? user?.avatarMedium, profile.url);
    profile.followers = parseSocialCount(stats?.followerCount ?? null);
    profile.following = parseSocialCount(stats?.followingCount ?? null);
    profile.posts = parseSocialCount(stats?.videoCount ?? null);
    profile.verified = Boolean(user?.verified);

    const item = detail?.itemList?.[0];
    if (item) {
      const post = emptyPost();
      post.caption = multiline(item.desc, MAX_CAPTION);
      post.imageUrl = absoluteUrl(
        item.video?.cover ?? item.video?.originCover ?? item.video?.dynamicCover,
        profile.url,
      );
      post.publishedAt = isoDate(item.createTime ?? null);
      const likes = parseSocialCount(item.stats?.diggCount ?? null);
      post.stats = likes !== null ? `${formatCount(likes)} curtidas` : null;
      profile.latestPost = post;
    }

    profile.source = 'tiktok:json';
    return gotSomething(profile);
  }

  private tiktokFromPatterns(profile: SocialProfileData, page: string): boolean {
    const nickname = /"nickname":"([^"\\]{1,80})"/.exec(page)?.[1] ?? null;
    const signature = /"signature":"([^"]{0,600}?)"/.exec(page)?.[1] ?? null;
    const avatar = /"avatarLarger":"(https:[^"]+)"/.exec(page)?.[1] ?? null;
    const followers = /"followerCount":(\d+)/.exec(page)?.[1] ?? null;
    const following = /"followingCount":(\d+)/.exec(page)?.[1] ?? null;
    const videos = /"videoCount":(\d+)/.exec(page)?.[1] ?? null;
    if (!nickname && !avatar && !followers) return false;

    profile.displayName = clean(nickname, MAX_NAME);
    profile.bio = multiline(signature ? signature.replace(/\\n/g, '\n') : null, MAX_BIO);
    profile.avatarUrl = absoluteUrl(avatar, profile.url);
    profile.followers = parseSocialCount(followers);
    profile.following = parseSocialCount(following);
    profile.posts = parseSocialCount(videos);
    profile.source = 'tiktok:html';
    return true;
  }

  private async twitch(profile: SocialProfileData): Promise<boolean> {
    const page = await this.html(profile.url, CRAWLER_UA);
    if (!page) return false;
    const description = metaContent(page, ['og:description', 'twitter:description']);
    profile.displayName = clean(metaContent(page, ['og:title'])?.replace(/\s*[-|]\s*Twitch\s*$/i, ''), MAX_NAME);
    profile.bio = multiline(description, MAX_BIO);
    profile.avatarUrl = absoluteUrl(metaContent(page, ['og:image', 'twitter:image']), profile.url);
    const counts = countsFromText(description);
    profile.followers = counts.followers;
    profile.following = counts.following;
    profile.posts = counts.posts;
    profile.source = 'twitch:og';
    return Boolean(profile.displayName ?? profile.avatarUrl);
  }

  private async openGraph(profile: SocialProfileData): Promise<boolean> {
    for (const userAgent of [BROWSER_UA, CRAWLER_UA]) {
      const page = await this.html(profile.url, userAgent);
      if (!page) continue;
      const title = metaContent(page, ['og:title', 'twitter:title']);
      const description = metaContent(page, ['og:description', 'twitter:description', 'description']);
      const image = metaContent(page, ['og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image']);
      const siteName = metaContent(page, ['og:site_name']);
      if (!title && !description && !image) continue;

      profile.displayName = clean(title, MAX_NAME);
      profile.bio = multiline(description, MAX_BIO);
      profile.avatarUrl = absoluteUrl(image, profile.url);
      profile.category = profile.category ?? clean(siteName, MAX_CATEGORY);
      const counts = countsFromText(description);
      profile.followers = counts.followers;
      profile.following = counts.following;
      profile.posts = counts.posts;
      profile.source = 'og';
      return true;
    }
    return false;
  }
}
