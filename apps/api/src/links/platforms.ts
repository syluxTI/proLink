import type { Platform } from '../generated/prisma/enums.js';
import { normalizeHttpUrl, normalizeMailto } from '../common/utils/url.js';

export interface PlatformSpec {
  key: Platform;
  name: string;
  hosts: string[];
  buildUrl?: (handle: string) => string;
  handlePattern?: RegExp;
}

const HANDLE = /^[A-Za-z0-9._-]{1,64}$/;
const PHONE = /^\+?[0-9]{8,15}$/;

export const PLATFORMS: Record<Platform, PlatformSpec> = {
  INSTAGRAM: { key: 'INSTAGRAM', name: 'Instagram', hosts: ['instagram.com'], handlePattern: HANDLE, buildUrl: (h) => `https://instagram.com/${h}` },
  TIKTOK: { key: 'TIKTOK', name: 'TikTok', hosts: ['tiktok.com'], handlePattern: HANDLE, buildUrl: (h) => `https://www.tiktok.com/@${h}` },
  YOUTUBE: { key: 'YOUTUBE', name: 'YouTube', hosts: ['youtube.com', 'youtu.be'], handlePattern: HANDLE, buildUrl: (h) => `https://www.youtube.com/@${h}` },
  X: { key: 'X', name: 'X', hosts: ['x.com', 'twitter.com'], handlePattern: HANDLE, buildUrl: (h) => `https://x.com/${h}` },
  LINKEDIN: { key: 'LINKEDIN', name: 'LinkedIn', hosts: ['linkedin.com'], handlePattern: HANDLE, buildUrl: (h) => `https://www.linkedin.com/in/${h}` },
  GITHUB: { key: 'GITHUB', name: 'GitHub', hosts: ['github.com'], handlePattern: HANDLE, buildUrl: (h) => `https://github.com/${h}` },
  WHATSAPP: { key: 'WHATSAPP', name: 'WhatsApp', hosts: ['wa.me', 'whatsapp.com'], handlePattern: PHONE, buildUrl: (h) => `https://wa.me/${h.replace(/^\+/, '')}` },
  TELEGRAM: { key: 'TELEGRAM', name: 'Telegram', hosts: ['t.me', 'telegram.me'], handlePattern: HANDLE, buildUrl: (h) => `https://t.me/${h}` },
  FACEBOOK: { key: 'FACEBOOK', name: 'Facebook', hosts: ['facebook.com', 'fb.com'], handlePattern: HANDLE, buildUrl: (h) => `https://facebook.com/${h}` },
  THREADS: { key: 'THREADS', name: 'Threads', hosts: ['threads.net', 'threads.com'], handlePattern: HANDLE, buildUrl: (h) => `https://www.threads.net/@${h}` },
  PINTEREST: { key: 'PINTEREST', name: 'Pinterest', hosts: ['pinterest.com'], handlePattern: HANDLE, buildUrl: (h) => `https://pinterest.com/${h}` },
  SPOTIFY: { key: 'SPOTIFY', name: 'Spotify', hosts: ['open.spotify.com', 'spotify.com'] },
  TWITCH: { key: 'TWITCH', name: 'Twitch', hosts: ['twitch.tv'], handlePattern: HANDLE, buildUrl: (h) => `https://twitch.tv/${h}` },
  DISCORD: { key: 'DISCORD', name: 'Discord', hosts: ['discord.gg', 'discord.com'] },
  BEHANCE: { key: 'BEHANCE', name: 'Behance', hosts: ['behance.net'], handlePattern: HANDLE, buildUrl: (h) => `https://behance.net/${h}` },
  DRIBBBLE: { key: 'DRIBBBLE', name: 'Dribbble', hosts: ['dribbble.com'], handlePattern: HANDLE, buildUrl: (h) => `https://dribbble.com/${h}` },
  MEDIUM: { key: 'MEDIUM', name: 'Medium', hosts: ['medium.com'], handlePattern: HANDLE, buildUrl: (h) => `https://medium.com/@${h}` },
  SUBSTACK: { key: 'SUBSTACK', name: 'Substack', hosts: ['substack.com'], handlePattern: HANDLE, buildUrl: (h) => `https://${h}.substack.com` },
  EMAIL: { key: 'EMAIL', name: 'E-mail', hosts: [] },
  WEBSITE: { key: 'WEBSITE', name: 'Site', hosts: [] },
  CUSTOM: { key: 'CUSTOM', name: 'Link', hosts: [] },
};

export interface ResolvedLink {
  url: string;
  handle: string | null;
}

export function resolveLink(platform: Platform, input: { url?: string; handle?: string }): ResolvedLink {
  const spec = PLATFORMS[platform];
  const handle = input.handle?.trim().replace(/^@/, '') || undefined;

  if (platform === 'EMAIL') {
    const source = input.url?.trim() || handle;
    if (!source) throw new Error('E-mail address is required');
    const url = normalizeMailto(source);
    return { url, handle: url.replace(/^mailto:/, '') };
  }

  if (handle && spec.handlePattern && !spec.handlePattern.test(handle)) {
    throw new Error(`Invalid ${spec.name} handle`);
  }

  let url: string;
  if (input.url?.trim()) {
    url = normalizeHttpUrl(input.url);
  } else if (handle && spec.buildUrl) {
    url = normalizeHttpUrl(spec.buildUrl(handle));
  } else {
    throw new Error(`A URL is required for ${spec.name}`);
  }

  if (spec.hosts.length > 0) {
    const host = new URL(url).hostname.toLowerCase();
    const allowed = spec.hosts.some((h) => host === h || host.endsWith(`.${h}`));
    if (!allowed) {
      throw new Error(`URL must point to ${spec.hosts.join(' or ')} for ${spec.name}`);
    }
  }

  return { url, handle: handle ?? null };
}
