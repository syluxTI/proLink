import type { Platform } from '../generated/prisma/enums.js';
import { normalizeHttpUrl, normalizeMailto } from '../common/utils/url.js';

export interface PlatformSpec {
  key: Platform;
  name: string;
  hosts: string[];
  buildUrl?: (handle: string) => string;
  handlePattern?: RegExp;
  adult?: boolean;
  fullUrlOnly?: boolean;
  verifiable?: boolean;
  example?: string;
}

const HANDLE = /^(?!.*\.\.)[A-Za-z0-9._-]{1,64}$/;
const HANDLE_DOTTED = /^(?!.*\.\.)[A-Za-z0-9](?:[A-Za-z0-9._-]{0,126}[A-Za-z0-9])?$/;
const HANDLE_ODYSEE = /^(?!.*\.\.)[A-Za-z0-9._-]{1,64}(?::[A-Za-z0-9]{1,16})?$/;
const PHONE = /^\+?[0-9]{8,15}$/;

export const PLATFORMS: Record<Platform, PlatformSpec> = {
  INSTAGRAM: { key: 'INSTAGRAM', name: 'Instagram', hosts: ['instagram.com'], handlePattern: HANDLE, buildUrl: (h) => `https://instagram.com/${h}`, verifiable: false, example: 'https://www.instagram.com/kberror/' },
  TIKTOK: { key: 'TIKTOK', name: 'TikTok', hosts: ['tiktok.com'], handlePattern: HANDLE, buildUrl: (h) => `https://www.tiktok.com/@${h}`, example: 'https://www.tiktok.com/@mrbeast' },
  YOUTUBE: { key: 'YOUTUBE', name: 'YouTube', hosts: ['youtube.com', 'youtu.be'], handlePattern: HANDLE, buildUrl: (h) => `https://www.youtube.com/@${h}`, example: 'https://www.youtube.com/@MrBeast' },
  X: { key: 'X', name: 'X', hosts: ['x.com', 'twitter.com'], handlePattern: HANDLE, buildUrl: (h) => `https://x.com/${h}`, example: 'https://x.com/SnowiiTS' },
  LINKEDIN: { key: 'LINKEDIN', name: 'LinkedIn', hosts: ['linkedin.com'], handlePattern: HANDLE, buildUrl: (h) => `https://www.linkedin.com/in/${h}`, example: 'https://www.linkedin.com/in/williamhgates/' },
  GITHUB: { key: 'GITHUB', name: 'GitHub', hosts: ['github.com'], handlePattern: HANDLE, buildUrl: (h) => `https://github.com/${h}`, example: 'https://github.com/luishdsg' },
  WHATSAPP: { key: 'WHATSAPP', name: 'WhatsApp', hosts: ['wa.me', 'whatsapp.com'], handlePattern: PHONE, buildUrl: (h) => `https://wa.me/${h.replace(/^\+/, '')}`, example: 'https://wa.me/5511999999999' },
  TELEGRAM: { key: 'TELEGRAM', name: 'Telegram', hosts: ['t.me', 'telegram.me'], handlePattern: HANDLE, buildUrl: (h) => `https://t.me/${h}`, example: 'https://t.me/seu_usuario' },
  FACEBOOK: { key: 'FACEBOOK', name: 'Facebook', hosts: ['facebook.com', 'web.facebook.com', 'm.facebook.com', 'fb.com'], handlePattern: HANDLE_DOTTED, buildUrl: (h) => `https://facebook.com/${h}`, example: 'https://web.facebook.com/luis.hdsg/' },
  THREADS: { key: 'THREADS', name: 'Threads', hosts: ['threads.net', 'threads.com'], handlePattern: HANDLE, buildUrl: (h) => `https://www.threads.com/@${h}`, verifiable: false, example: 'https://www.threads.com/@kberror' },
  PINTEREST: { key: 'PINTEREST', name: 'Pinterest', hosts: ['pinterest.com', 'br.pinterest.com'], handlePattern: HANDLE, buildUrl: (h) => `https://pinterest.com/${h}`, verifiable: false, example: 'https://pinterest.com/Chicavirabrikin/' },
  SPOTIFY: { key: 'SPOTIFY', name: 'Spotify', hosts: ['open.spotify.com', 'spotify.com'], fullUrlOnly: true, example: 'https://open.spotify.com/artist/0du5cEVh5yTK9QJze8zA0C' },
  TWITCH: { key: 'TWITCH', name: 'Twitch', hosts: ['twitch.tv'], handlePattern: HANDLE, buildUrl: (h) => `https://www.twitch.tv/${h}`, verifiable: false, example: 'https://www.twitch.tv/cellbit' },
  DISCORD: { key: 'DISCORD', name: 'Discord', hosts: ['discord.gg', 'discord.com'], fullUrlOnly: true, example: 'https://discord.gg/seu-convite' },
  BEHANCE: { key: 'BEHANCE', name: 'Behance', hosts: ['behance.net'], handlePattern: HANDLE, buildUrl: (h) => `https://behance.net/${h}`, example: 'https://www.behance.net/louisslane' },
  DRIBBBLE: { key: 'DRIBBBLE', name: 'Dribbble', hosts: ['dribbble.com'], handlePattern: HANDLE, buildUrl: (h) => `https://dribbble.com/${h}`, example: 'https://dribbble.com/louis-slane' },
  MEDIUM: { key: 'MEDIUM', name: 'Medium', hosts: ['medium.com'], handlePattern: HANDLE, buildUrl: (h) => `https://medium.com/@${h}`, example: 'https://medium.com/@ryanchenkie_40935' },
  SUBSTACK: { key: 'SUBSTACK', name: 'Substack', hosts: ['substack.com'], handlePattern: HANDLE, buildUrl: (h) => `https://substack.com/@${h}`, example: 'https://substack.com/@dieworkwear' },
  ODYSEE: { key: 'ODYSEE', name: 'Odysee', hosts: ['odysee.com'], handlePattern: HANDLE_ODYSEE, buildUrl: (h) => `https://odysee.com/@${h}`, example: 'https://odysee.com/@perrywinkle:8' },
  BLUESKY: { key: 'BLUESKY', name: 'Bluesky', hosts: ['bsky.app'], handlePattern: HANDLE_DOTTED, buildUrl: (h) => `https://bsky.app/profile/${h}`, example: 'https://bsky.app/profile/mrbeastyt.bsky.social' },
  SNAPCHAT: { key: 'SNAPCHAT', name: 'Snapchat', hosts: ['snapchat.com'], handlePattern: HANDLE, buildUrl: (h) => `https://www.snapchat.com/@${h}`, example: 'https://www.snapchat.com/@teamsnapchat' },
  REDDIT: { key: 'REDDIT', name: 'Reddit', hosts: ['reddit.com'], handlePattern: HANDLE, buildUrl: (h) => `https://www.reddit.com/r/${h}`, verifiable: false, example: 'https://www.reddit.com/r/MrBeast/' },
  QUORA: { key: 'QUORA', name: 'Quora', hosts: ['quora.com'], handlePattern: HANDLE_DOTTED, buildUrl: (h) => `https://www.quora.com/profile/${h}`, example: 'https://www.quora.com/profile/Mr-Noah-Ayara' },
  VIBER: { key: 'VIBER', name: 'Viber', hosts: ['viber.com', 'invite.viber.com'], fullUrlOnly: true, example: 'https://invite.viber.com/?g2=...' },
  BAIDU_TIEBA: { key: 'BAIDU_TIEBA', name: 'Baidu Tieba', hosts: ['tieba.baidu.com', 'baidu.com'], fullUrlOnly: true, example: 'https://tieba.baidu.com/home/main?un=seu_usuario' },
  LINE: { key: 'LINE', name: 'LINE', hosts: ['line.me', 'liff.line.me'], fullUrlOnly: true, example: 'https://line.me/seu_id' },
  AMEBA: { key: 'AMEBA', name: 'Ameba', hosts: ['ameba.jp'], handlePattern: HANDLE_DOTTED, buildUrl: (h) => `https://www.ameba.jp/profile/ameba/${h}/`, example: 'https://www.ameba.jp/profile/ameba/chunta-2011/' },
  ONLYFANS: { key: 'ONLYFANS', name: 'OnlyFans', hosts: ['onlyfans.com'], handlePattern: HANDLE, buildUrl: (h) => `https://onlyfans.com/${h}`, adult: true, verifiable: false, example: 'https://onlyfans.com/seu_usuario' },
  PRIVACY: { key: 'PRIVACY', name: 'Privacy', hosts: ['privacy.com.br'], handlePattern: HANDLE, buildUrl: (h) => `https://privacy.com.br/checkout/${h}`, adult: true, example: 'https://privacy.com.br/checkout/seu_usuario' },
  FANSLY: { key: 'FANSLY', name: 'Fansly', hosts: ['fansly.com'], handlePattern: HANDLE, buildUrl: (h) => `https://fansly.com/${h}`, adult: true, example: 'https://fansly.com/seu_usuario' },
  LOYALFANS: { key: 'LOYALFANS', name: 'LoyalFans', hosts: ['loyalfans.com'], handlePattern: HANDLE, buildUrl: (h) => `https://www.loyalfans.com/${h}`, adult: true, example: 'https://www.loyalfans.com/seu_usuario' },
  FANVUE: { key: 'FANVUE', name: 'Fanvue', hosts: ['fanvue.com'], handlePattern: HANDLE, buildUrl: (h) => `https://www.fanvue.com/${h}`, adult: true, example: 'https://www.fanvue.com/seu_usuario' },
  PORNHUB: { key: 'PORNHUB', name: 'Pornhub', hosts: ['pornhub.com', 'www.pornhub.com'], handlePattern: HANDLE, buildUrl: (h) => `https://pornhub.com/users/${h}`, adult: true, example: 'https://pornhub.com/users/seu_usuario' },
  XVIDEOS: { key: 'XVIDEOS', name: 'XVideos', hosts: ['xvideos.com'], handlePattern: HANDLE, buildUrl: (h) => `https://www.xvideos.com/profiles/${h}`, adult: true, example: 'https://www.xvideos.com/profiles/seu_usuario' },
  XHAMSTER: { key: 'XHAMSTER', name: 'xHamster', hosts: ['xhamster.com'], handlePattern: HANDLE, buildUrl: (h) => `https://xhamster.com/users/${h}`, adult: true, example: 'https://xhamster.com/users/seu_usuario' },
  EMAIL: { key: 'EMAIL', name: 'E-mail', hosts: [], example: 'mailto:voce@exemplo.com' },
  WEBSITE: { key: 'WEBSITE', name: 'Site', hosts: [], example: 'https://seusite.com.br' },
  CUSTOM: { key: 'CUSTOM', name: 'Link', hosts: [], example: 'https://exemplo.com/sua-pagina' },
};

export function isAdultPlatform(platform: Platform): boolean {
  return PLATFORMS[platform].adult === true;
}

export function isVerifiable(platform: Platform): boolean {
  return PLATFORMS[platform].verifiable !== false;
}

export function acceptsHandle(platform: Platform): boolean {
  const spec = PLATFORMS[platform];
  return typeof spec.buildUrl === 'function' && spec.fullUrlOnly !== true;
}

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
