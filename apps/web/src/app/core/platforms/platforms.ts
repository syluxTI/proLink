import {
  siAmeba,
  siBaidu,
  siBehance,
  siBluesky,
  siDiscord,
  siDribbble,
  siFacebook,
  siGithub,
  siInstagram,
  siLine,
  siMedium,
  siOdysee,
  siOnlyfans,
  siPinterest,
  siQuora,
  siReddit,
  siSnapchat,
  siSpotify,
  siSubstack,
  siTelegram,
  siThreads,
  siTiktok,
  siTwitch,
  siViber,
  siWhatsapp,
  siX,
  siYoutube,
} from 'simple-icons';
import type { Platform } from '../api/api.types';

export type PlatformCta =
  | 'open'
  | 'watch'
  | 'listen'
  | 'chat'
  | 'view'
  | 'read'
  | 'join'
  | 'portfolio'
  | 'subscribe'
  | 'email'
  | 'site'
  | 'link';

export type HandleToken =
  | 'username'
  | 'handle'
  | 'channel'
  | 'profile'
  | 'fullName'
  | 'newsletter'
  | 'email'
  | 'phone'
  | 'invite'
  | 'siteHost';

export interface PlatformMeta {
  key: Platform;
  name: string;
  nameKey: string | null;
  path: string;
  color: string;
  gradient: string;
  dark?: boolean;
  acceptsHandle: boolean;
  handleToken: HandleToken | null;
  urlTemplate: string | null;
  prefix: string;
  cta: PlatformCta;
  example: string;
  adult?: boolean;
  fullUrlOnly?: boolean;
  verifiable?: boolean;
}

const LINKEDIN_PATH =
  'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z';
const MAIL_PATH =
  'M2 5.5A2.5 2.5 0 014.5 3h15A2.5 2.5 0 0122 5.5v13a2.5 2.5 0 01-2.5 2.5h-15A2.5 2.5 0 012 18.5v-13zm2.3-.5l7.7 6.3L19.7 5H4.3zM20 7.1l-7.37 6.03a1 1 0 01-1.26 0L4 7.1V18.5c0 .28.22.5.5.5h15a.5.5 0 00.5-.5V7.1z';
const GLOBE_PATH =
  'M12 2a10 10 0 100 20 10 10 0 000-20zm7.93 9h-3.02a15.6 15.6 0 00-1.3-5.36A8.03 8.03 0 0119.93 11zM12 4.07c.9 1.16 1.9 3.3 2.37 6.93H9.63C10.1 7.37 11.1 5.23 12 4.07zM4.07 13h3.02c.14 1.92.58 3.74 1.3 5.36A8.03 8.03 0 014.07 13zm3.02-2H4.07a8.03 8.03 0 014.32-5.36A15.6 15.6 0 007.09 11zM12 19.93c-.9-1.16-1.9-3.3-2.37-6.93h4.74c-.47 3.63-1.47 5.77-2.37 6.93zm3.61-1.57a15.6 15.6 0 001.3-5.36h3.02a8.03 8.03 0 01-4.32 5.36z';
const LINK_PATH =
  'M10.59 13.41a1 1 0 010-1.41l2.83-2.83a3 3 0 10-4.24-4.24L7.05 7.05a1 1 0 01-1.41-1.41l2.12-2.13a5 5 0 117.07 7.07l-2.83 2.83a1 1 0 01-1.41 0zm2.82-2.82a1 1 0 010 1.41l-2.83 2.83a3 3 0 104.24 4.24l2.13-2.12a1 1 0 011.41 1.41l-2.12 2.13a5 5 0 11-7.07-7.07l2.83-2.83a1 1 0 011.41 0z';

const PRIVACY_PATH =
  'M12 2L4 5v6.2c0 4.9 3.4 9.1 8 10.8 4.6-1.7 8-5.9 8-10.8V5z';
const FANSLY_PATH =
  'M6 4h12v3.4H9.6v3.1h7.2v3.4H9.6V20H6z';
const LOYALFANS_PATH =
  'M12 20.3l-1.4-1.3C5.4 14.3 2 11.2 2 7.5 2 4.4 4.4 2 7.5 2c1.7 0 3.4.8 4.5 2.1C13.1 2.8 14.8 2 16.5 2 19.6 2 22 4.4 22 7.5c0 3.7-3.4 6.8-8.6 11.5z';
const FANVUE_PATH =
  'M3.6 4h4.1l4.3 11.2L16.3 4h4.1l-6.3 16h-4.2z';
const PORNHUB_PATH =
  'M3.5 4.4h3v15.2h-3zM8.5 4.4l11.6 7.6-11.6 7.6z';
const XVIDEOS_PATH =
  'M4 4h4l4 5 4-5h4l-6 8 6 8h-4l-4-5-4 5H4l6-8z';
const XHAMSTER_PATH =
  'M5.4 3.3l15.3 15.3-2.1 2.1L3.3 5.4zM18.6 3.3l2.1 2.1L5.4 20.7l-2.1-2.1z';

function g(from: string, to: string): string {
  return `linear-gradient(145deg, ${from} 0%, ${to} 100%)`;
}

export const PLATFORM_META: Record<Platform, PlatformMeta> = {
  INSTAGRAM: { key: 'INSTAGRAM', name: 'Instagram', nameKey: null, path: siInstagram.path, color: '#E1306C', gradient: 'linear-gradient(145deg,#feda75 0%,#fa7e1e 30%,#d62976 60%,#962fbf 85%,#4f5bd5 100%)', acceptsHandle: true, handleToken: 'username', urlTemplate: 'https://instagram.com/{handle}', prefix: '@', cta: 'open', verifiable: false, example: 'https://www.instagram.com/kberror/' },
  TIKTOK: { key: 'TIKTOK', name: 'TikTok', nameKey: null, path: siTiktok.path, color: '#010101', gradient: g('#2b2b2b', '#000000'), dark: true, acceptsHandle: true, handleToken: 'username', urlTemplate: 'https://www.tiktok.com/@{handle}', prefix: '@', cta: 'open', example: 'https://www.tiktok.com/@mrbeast' },
  YOUTUBE: { key: 'YOUTUBE', name: 'YouTube', nameKey: null, path: siYoutube.path, color: '#FF0000', gradient: g('#ff3b30', '#c40000'), acceptsHandle: true, handleToken: 'channel', urlTemplate: 'https://www.youtube.com/@{handle}', prefix: '@', cta: 'watch', example: 'https://www.youtube.com/@MrBeast' },
  X: { key: 'X', name: 'X', nameKey: null, path: siX.path, color: '#000000', gradient: g('#333333', '#000000'), dark: true, acceptsHandle: true, handleToken: 'handle', urlTemplate: 'https://x.com/{handle}', prefix: '@', cta: 'open', example: 'https://x.com/SnowiiTS' },
  LINKEDIN: { key: 'LINKEDIN', name: 'LinkedIn', nameKey: null, path: LINKEDIN_PATH, color: '#0A66C2', gradient: g('#1a8ae5', '#0a66c2'), acceptsHandle: true, handleToken: 'fullName', urlTemplate: 'https://linkedin.com/in/{handle}', prefix: 'in/', cta: 'view', example: 'https://www.linkedin.com/in/williamhgates/' },
  GITHUB: { key: 'GITHUB', name: 'GitHub', nameKey: null, path: siGithub.path, color: '#181717', gradient: g('#3b3b3b', '#181717'), dark: true, acceptsHandle: true, handleToken: 'handle', urlTemplate: 'https://github.com/{handle}', prefix: '@', cta: 'view', example: 'https://github.com/luishdsg' },
  WHATSAPP: { key: 'WHATSAPP', name: 'WhatsApp', nameKey: null, path: siWhatsapp.path, color: '#25D366', gradient: g('#5ff08a', '#1bb955'), acceptsHandle: true, handleToken: 'phone', urlTemplate: 'https://wa.me/{handle}', prefix: '', cta: 'chat', example: 'https://wa.me/5511999998888' },
  TELEGRAM: { key: 'TELEGRAM', name: 'Telegram', nameKey: null, path: siTelegram.path, color: '#26A5E4', gradient: g('#4fc3f7', '#1e8fd0'), acceptsHandle: true, handleToken: 'handle', urlTemplate: 'https://t.me/{handle}', prefix: '@', cta: 'open', example: 'https://t.me/seu_usuario' },
  FACEBOOK: { key: 'FACEBOOK', name: 'Facebook', nameKey: null, path: siFacebook.path, color: '#0866FF', gradient: g('#3b8bff', '#0855d6'), acceptsHandle: true, handleToken: 'profile', urlTemplate: 'https://facebook.com/{handle}', prefix: '', cta: 'open', example: 'https://web.facebook.com/luis.hdsg/' },
  THREADS: { key: 'THREADS', name: 'Threads', nameKey: null, path: siThreads.path, color: '#000000', gradient: g('#2a2a2a', '#000000'), dark: true, acceptsHandle: true, handleToken: 'username', urlTemplate: 'https://www.threads.com/@{handle}', prefix: '@', cta: 'open', verifiable: false, example: 'https://www.threads.com/@kberror' },
  PINTEREST: { key: 'PINTEREST', name: 'Pinterest', nameKey: null, path: siPinterest.path, color: '#BD081C', gradient: g('#e60023', '#a0061a'), acceptsHandle: true, handleToken: 'handle', urlTemplate: 'https://pinterest.com/{handle}', prefix: '@', cta: 'view', verifiable: false, example: 'https://pinterest.com/Chicavirabrikin/' },
  SPOTIFY: { key: 'SPOTIFY', name: 'Spotify', nameKey: null, path: siSpotify.path, color: '#1ED760', gradient: g('#1ed760', '#15903f'), acceptsHandle: false, handleToken: null, urlTemplate: 'https://open.spotify.com/artist/...', prefix: '', cta: 'listen', example: 'https://open.spotify.com/artist/0du5cEVh5yTK9QJze8zA0C', fullUrlOnly: true },
  TWITCH: { key: 'TWITCH', name: 'Twitch', nameKey: null, path: siTwitch.path, color: '#9146FF', gradient: g('#a970ff', '#7b2fe0'), acceptsHandle: true, handleToken: 'channel', urlTemplate: 'https://www.twitch.tv/{handle}', prefix: '', cta: 'watch', verifiable: false, example: 'https://www.twitch.tv/cellbit' },
  DISCORD: { key: 'DISCORD', name: 'Discord', nameKey: null, path: siDiscord.path, color: '#5865F2', gradient: g('#7289da', '#4752c4'), acceptsHandle: false, handleToken: 'invite', urlTemplate: 'https://discord.gg/{handle}', prefix: '', cta: 'join', example: 'https://discord.gg/seu-convite', fullUrlOnly: true },
  BEHANCE: { key: 'BEHANCE', name: 'Behance', nameKey: null, path: siBehance.path, color: '#1769FF', gradient: g('#3d86ff', '#0d55d6'), acceptsHandle: true, handleToken: 'handle', urlTemplate: 'https://behance.net/{handle}', prefix: '', cta: 'portfolio', example: 'https://www.behance.net/louisslane' },
  DRIBBBLE: { key: 'DRIBBBLE', name: 'Dribbble', nameKey: null, path: siDribbble.path, color: '#EA4C89', gradient: g('#f27aa8', '#d3326f'), acceptsHandle: true, handleToken: 'handle', urlTemplate: 'https://dribbble.com/{handle}', prefix: '', cta: 'view', example: 'https://dribbble.com/louis-slane' },
  MEDIUM: { key: 'MEDIUM', name: 'Medium', nameKey: null, path: siMedium.path, color: '#000000', gradient: g('#2e2e2e', '#000000'), dark: true, acceptsHandle: true, handleToken: 'handle', urlTemplate: 'https://medium.com/@{handle}', prefix: '@', cta: 'read', example: 'https://medium.com/@ryanchenkie_40935' },
  SUBSTACK: { key: 'SUBSTACK', name: 'Substack', nameKey: null, path: siSubstack.path, color: '#FF6719', gradient: g('#ff8a4c', '#e5540f'), acceptsHandle: true, handleToken: 'newsletter', urlTemplate: 'https://substack.com/@{handle}', prefix: '', cta: 'subscribe', example: 'https://substack.com/@dieworkwear' },
  ODYSEE: { key: 'ODYSEE', name: 'Odysee', nameKey: null, path: siOdysee.path, color: '#EF1970', gradient: g('#f8558f', '#c71259'), acceptsHandle: true, handleToken: 'channel', urlTemplate: 'https://odysee.com/@{handle}', prefix: '@', cta: 'watch', example: 'https://odysee.com/@perrywinkle:8' },
  BLUESKY: { key: 'BLUESKY', name: 'Bluesky', nameKey: null, path: siBluesky.path, color: '#1185FE', gradient: g('#4aa8ff', '#0a6ad6'), acceptsHandle: true, handleToken: 'handle', urlTemplate: 'https://bsky.app/profile/{handle}', prefix: '@', cta: 'open', example: 'https://bsky.app/profile/mrbeastyt.bsky.social' },
  SNAPCHAT: { key: 'SNAPCHAT', name: 'Snapchat', nameKey: null, path: siSnapchat.path, color: '#FFFC00', gradient: g('#fffd5c', '#e6e300'), acceptsHandle: true, handleToken: 'username', urlTemplate: 'https://www.snapchat.com/@{handle}', prefix: '@', cta: 'open', example: 'https://www.snapchat.com/@mrbeast' },
  REDDIT: { key: 'REDDIT', name: 'Reddit', nameKey: null, path: siReddit.path, color: '#FF4500', gradient: g('#ff6a33', '#d63a00'), acceptsHandle: true, handleToken: 'handle', urlTemplate: 'https://www.reddit.com/r/{handle}', prefix: 'r/', cta: 'read', verifiable: false, example: 'https://www.reddit.com/r/MrBeast/' },
  QUORA: { key: 'QUORA', name: 'Quora', nameKey: null, path: siQuora.path, color: '#B92B27', gradient: g('#d9453f', '#8f1f1c'), acceptsHandle: true, handleToken: 'profile', urlTemplate: 'https://www.quora.com/profile/{handle}', prefix: 'profile/', cta: 'read', example: 'https://www.quora.com/profile/Mr-Noah-Ayara' },
  VIBER: { key: 'VIBER', name: 'Viber', nameKey: null, path: siViber.path, color: '#7360F2', gradient: g('#9388f7', '#5a46d6'), acceptsHandle: false, handleToken: 'invite', urlTemplate: null, prefix: '', cta: 'chat', example: 'https://invite.viber.com/?g2=seu-convite', fullUrlOnly: true },
  BAIDU_TIEBA: { key: 'BAIDU_TIEBA', name: 'Tieba', nameKey: null, path: siBaidu.path, color: '#2932E1', gradient: g('#5a61f0', '#1f27b8'), acceptsHandle: false, handleToken: null, urlTemplate: null, prefix: '', cta: 'open', example: 'https://tieba.baidu.com/home/main?un=seu_usuario', fullUrlOnly: true },
  LINE: { key: 'LINE', name: 'LINE', nameKey: null, path: siLine.path, color: '#00C300', gradient: g('#4ade4a', '#009e00'), acceptsHandle: false, handleToken: null, urlTemplate: null, prefix: '', cta: 'chat', example: 'https://line.me/seu_id', fullUrlOnly: true },
  AMEBA: { key: 'AMEBA', name: 'Ameba', nameKey: null, path: siAmeba.path, color: '#2D8C3C', gradient: g('#4cb65c', '#1f6b2b'), acceptsHandle: true, handleToken: 'username', urlTemplate: 'https://www.ameba.jp/profile/ameba/{handle}/', prefix: '', cta: 'read', example: 'https://www.ameba.jp/profile/ameba/chunta-2011/' },
  ONLYFANS: { key: 'ONLYFANS', name: 'OnlyFans', nameKey: null, path: siOnlyfans.path, color: '#00AFF0', gradient: g('#45c9f7', '#0090c7'), acceptsHandle: true, handleToken: 'username', urlTemplate: 'https://onlyfans.com/{handle}', prefix: '', cta: 'view', verifiable: false, example: 'https://onlyfans.com/veronicaperassotv', adult: true },
  PRIVACY: { key: 'PRIVACY', name: 'Privacy', nameKey: null, path: PRIVACY_PATH, color: '#FF2E63', gradient: g('#ff6a8d', '#d61c47'), acceptsHandle: true, handleToken: 'username', urlTemplate: 'https://privacy.com.br/checkout/{handle}', prefix: '', cta: 'view', example: 'https://privacy.com.br/checkout/Bellybarbizinha', adult: true },
  FANSLY: { key: 'FANSLY', name: 'Fansly', nameKey: null, path: FANSLY_PATH, color: '#1B82E2', gradient: g('#4ea4f0', '#1366b8'), acceptsHandle: true, handleToken: 'username', urlTemplate: 'https://fansly.com/{handle}', prefix: '', cta: 'view', example: 'https://fansly.com/CraigslistModel', adult: true },
  LOYALFANS: { key: 'LOYALFANS', name: 'LoyalFans', nameKey: null, path: LOYALFANS_PATH, color: '#DD2E44', gradient: g('#ec5f71', '#b31f31'), acceptsHandle: true, handleToken: 'username', urlTemplate: 'https://www.loyalfans.com/{handle}', prefix: '', cta: 'view', example: 'https://www.loyalfans.com/pixiejames', adult: true },
  FANVUE: { key: 'FANVUE', name: 'Fanvue', nameKey: null, path: FANVUE_PATH, color: '#000000', gradient: g('#2a2a2a', '#000000'), dark: true, acceptsHandle: true, handleToken: 'username', urlTemplate: 'https://www.fanvue.com/{handle}', prefix: '', cta: 'view', example: 'https://www.fanvue.com/bella', adult: true },
  PORNHUB: { key: 'PORNHUB', name: 'Pornhub', nameKey: null, path: PORNHUB_PATH, color: '#FF9000', gradient: g('#ffab3d', '#d67600'), acceptsHandle: true, handleToken: 'username', urlTemplate: 'https://pornhub.com/users/{handle}', prefix: '', cta: 'watch', example: 'https://pornhub.com/users/demanghumanm', adult: true },
  XVIDEOS: { key: 'XVIDEOS', name: 'XVideos', nameKey: null, path: XVIDEOS_PATH, color: '#C9211E', gradient: g('#e04442', '#9e1816'), acceptsHandle: true, handleToken: 'username', urlTemplate: 'https://www.xvideos.com/profiles/{handle}', prefix: '', cta: 'watch', example: 'https://www.xvideos.com/profiles/chica-vira-brikin', adult: true },
  XHAMSTER: { key: 'XHAMSTER', name: 'xHamster', nameKey: null, path: XHAMSTER_PATH, color: '#E37B00', gradient: g('#f59a2e', '#b35f00'), acceptsHandle: true, handleToken: 'username', urlTemplate: 'https://xhamster.com/users/{handle}', prefix: '', cta: 'watch', example: 'https://xhamster.com/users/felixhayid33', adult: true },
  EMAIL: { key: 'EMAIL', name: 'E-mail', nameKey: 'platform.name.EMAIL', path: MAIL_PATH, color: '#0066FF', gradient: g('#5ac8fa', '#007aff'), acceptsHandle: true, handleToken: 'email', urlTemplate: null, prefix: '', cta: 'email', example: 'voce@exemplo.com' },
  WEBSITE: { key: 'WEBSITE', name: 'Site', nameKey: 'platform.name.WEBSITE', path: GLOBE_PATH, color: '#34C759', gradient: g('#5e5ce6', '#3634a3'), acceptsHandle: false, handleToken: 'siteHost', urlTemplate: 'https://{handle}', prefix: '', cta: 'site', example: 'https://seusite.com.br' },
  CUSTOM: { key: 'CUSTOM', name: 'Link', nameKey: 'platform.name.CUSTOM', path: LINK_PATH, color: '#8E8E93', gradient: g('#a2a2a8', '#636366'), acceptsHandle: false, handleToken: null, urlTemplate: 'https://', prefix: '', cta: 'link', example: 'https://' },
};

export const PLATFORM_LIST: PlatformMeta[] = Object.values(PLATFORM_META);

export const ADULT_PLATFORMS: readonly Platform[] = PLATFORM_LIST.filter((meta) => meta.adult === true).map(
  (meta) => meta.key,
);

export function platformMeta(key: Platform): PlatformMeta {
  return PLATFORM_META[key] ?? PLATFORM_META.CUSTOM;
}

export function isVerifiable(key: Platform): boolean {
  return PLATFORM_META[key]?.verifiable !== false;
}

export function isAdultPlatform(key: Platform): boolean {
  return PLATFORM_META[key]?.adult === true;
}

export function brandLine(hex: string): string {
  const value = hex.replace('#', '');
  if (value.length !== 6) return hex;
  const channels = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16));
  const lightness = (0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!) / 255;
  if (lightness > 0.22) return hex;
  const lift = (c: number) => Math.round(c + (255 - c) * 0.42);
  return `#${channels.map((c) => lift(c).toString(16).padStart(2, '0')).join('')}`;
}

export function displayHandle(platform: Platform, handle: string | null, url: string): string {
  const meta = platformMeta(platform);
  if (handle) return `${meta.prefix}${handle}`;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'mailto:') return parsed.pathname;
    return parsed.hostname.replace(/^www\./, '') + (parsed.pathname !== '/' ? parsed.pathname : '');
  } catch {
    return url;
  }
}
