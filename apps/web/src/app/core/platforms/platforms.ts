import {
  siBehance,
  siDiscord,
  siDribbble,
  siFacebook,
  siGithub,
  siInstagram,
  siMedium,
  siPinterest,
  siSpotify,
  siSubstack,
  siTelegram,
  siThreads,
  siTiktok,
  siTwitch,
  siWhatsapp,
  siX,
  siYoutube,
} from 'simple-icons';
import type { Platform } from '../api/api.types';

export interface PlatformMeta {
  key: Platform;
  name: string;
  path: string;
  color: string;
  gradient: string;
  dark?: boolean;
  acceptsHandle: boolean;
  handlePlaceholder: string;
  urlPlaceholder: string;
  prefix: string;
  cta: string;
}

const LINKEDIN_PATH =
  'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z';
const MAIL_PATH =
  'M2 5.5A2.5 2.5 0 014.5 3h15A2.5 2.5 0 0122 5.5v13a2.5 2.5 0 01-2.5 2.5h-15A2.5 2.5 0 012 18.5v-13zm2.3-.5l7.7 6.3L19.7 5H4.3zM20 7.1l-7.37 6.03a1 1 0 01-1.26 0L4 7.1V18.5c0 .28.22.5.5.5h15a.5.5 0 00.5-.5V7.1z';
const GLOBE_PATH =
  'M12 2a10 10 0 100 20 10 10 0 000-20zm7.93 9h-3.02a15.6 15.6 0 00-1.3-5.36A8.03 8.03 0 0119.93 11zM12 4.07c.9 1.16 1.9 3.3 2.37 6.93H9.63C10.1 7.37 11.1 5.23 12 4.07zM4.07 13h3.02c.14 1.92.58 3.74 1.3 5.36A8.03 8.03 0 014.07 13zm3.02-2H4.07a8.03 8.03 0 014.32-5.36A15.6 15.6 0 007.09 11zM12 19.93c-.9-1.16-1.9-3.3-2.37-6.93h4.74c-.47 3.63-1.47 5.77-2.37 6.93zm3.61-1.57a15.6 15.6 0 001.3-5.36h3.02a8.03 8.03 0 01-4.32 5.36z';
const LINK_PATH =
  'M10.59 13.41a1 1 0 010-1.41l2.83-2.83a3 3 0 10-4.24-4.24L7.05 7.05a1 1 0 01-1.41-1.41l2.12-2.13a5 5 0 117.07 7.07l-2.83 2.83a1 1 0 01-1.41 0zm2.82-2.82a1 1 0 010 1.41l-2.83 2.83a3 3 0 104.24 4.24l2.13-2.12a1 1 0 011.41 1.41l-2.12 2.13a5 5 0 11-7.07-7.07l2.83-2.83a1 1 0 011.41 0z';

function g(from: string, to: string): string {
  return `linear-gradient(145deg, ${from} 0%, ${to} 100%)`;
}

export const PLATFORM_META: Record<Platform, PlatformMeta> = {
  INSTAGRAM: { key: 'INSTAGRAM', name: 'Instagram', path: siInstagram.path, color: '#E1306C', gradient: 'linear-gradient(145deg,#feda75 0%,#fa7e1e 30%,#d62976 60%,#962fbf 85%,#4f5bd5 100%)', acceptsHandle: true, handlePlaceholder: 'seu.usuario', urlPlaceholder: 'https://instagram.com/seu.usuario', prefix: '@', cta: 'Abrir no Instagram' },
  TIKTOK: { key: 'TIKTOK', name: 'TikTok', path: siTiktok.path, color: '#010101', gradient: g('#2b2b2b', '#000000'), dark: true, acceptsHandle: true, handlePlaceholder: 'seu.usuario', urlPlaceholder: 'https://www.tiktok.com/@seu.usuario', prefix: '@', cta: 'Abrir no TikTok' },
  YOUTUBE: { key: 'YOUTUBE', name: 'YouTube', path: siYoutube.path, color: '#FF0000', gradient: g('#ff3b30', '#c40000'), acceptsHandle: true, handlePlaceholder: 'seucanal', urlPlaceholder: 'https://youtube.com/@seucanal', prefix: '@', cta: 'Assistir no YouTube' },
  X: { key: 'X', name: 'X', path: siX.path, color: '#000000', gradient: g('#333333', '#000000'), dark: true, acceptsHandle: true, handlePlaceholder: 'seuusuario', urlPlaceholder: 'https://x.com/seuusuario', prefix: '@', cta: 'Abrir no X' },
  LINKEDIN: { key: 'LINKEDIN', name: 'LinkedIn', path: LINKEDIN_PATH, color: '#0A66C2', gradient: g('#1a8ae5', '#0a66c2'), acceptsHandle: true, handlePlaceholder: 'seu-nome', urlPlaceholder: 'https://linkedin.com/in/seu-nome', prefix: 'in/', cta: 'Ver no LinkedIn' },
  GITHUB: { key: 'GITHUB', name: 'GitHub', path: siGithub.path, color: '#181717', gradient: g('#3b3b3b', '#181717'), dark: true, acceptsHandle: true, handlePlaceholder: 'seuusuario', urlPlaceholder: 'https://github.com/seuusuario', prefix: '@', cta: 'Ver no GitHub' },
  WHATSAPP: { key: 'WHATSAPP', name: 'WhatsApp', path: siWhatsapp.path, color: '#25D366', gradient: g('#5ff08a', '#1bb955'), acceptsHandle: true, handlePlaceholder: '+5511999999999', urlPlaceholder: 'https://wa.me/5511999999999', prefix: '', cta: 'Conversar no WhatsApp' },
  TELEGRAM: { key: 'TELEGRAM', name: 'Telegram', path: siTelegram.path, color: '#26A5E4', gradient: g('#4fc3f7', '#1e8fd0'), acceptsHandle: true, handlePlaceholder: 'seuusuario', urlPlaceholder: 'https://t.me/seuusuario', prefix: '@', cta: 'Abrir no Telegram' },
  FACEBOOK: { key: 'FACEBOOK', name: 'Facebook', path: siFacebook.path, color: '#0866FF', gradient: g('#3b8bff', '#0855d6'), acceptsHandle: true, handlePlaceholder: 'seu.perfil', urlPlaceholder: 'https://facebook.com/seu.perfil', prefix: '', cta: 'Abrir no Facebook' },
  THREADS: { key: 'THREADS', name: 'Threads', path: siThreads.path, color: '#000000', gradient: g('#2a2a2a', '#000000'), dark: true, acceptsHandle: true, handlePlaceholder: 'seu.usuario', urlPlaceholder: 'https://threads.net/@seu.usuario', prefix: '@', cta: 'Abrir no Threads' },
  PINTEREST: { key: 'PINTEREST', name: 'Pinterest', path: siPinterest.path, color: '#BD081C', gradient: g('#e60023', '#a0061a'), acceptsHandle: true, handlePlaceholder: 'seuusuario', urlPlaceholder: 'https://pinterest.com/seuusuario', prefix: '@', cta: 'Ver no Pinterest' },
  SPOTIFY: { key: 'SPOTIFY', name: 'Spotify', path: siSpotify.path, color: '#1ED760', gradient: g('#1ed760', '#15903f'), acceptsHandle: false, handlePlaceholder: '', urlPlaceholder: 'https://open.spotify.com/artist/...', prefix: '', cta: 'Ouvir no Spotify' },
  TWITCH: { key: 'TWITCH', name: 'Twitch', path: siTwitch.path, color: '#9146FF', gradient: g('#a970ff', '#7b2fe0'), acceptsHandle: true, handlePlaceholder: 'seucanal', urlPlaceholder: 'https://twitch.tv/seucanal', prefix: '', cta: 'Assistir na Twitch' },
  DISCORD: { key: 'DISCORD', name: 'Discord', path: siDiscord.path, color: '#5865F2', gradient: g('#7289da', '#4752c4'), acceptsHandle: false, handlePlaceholder: '', urlPlaceholder: 'https://discord.gg/convite', prefix: '', cta: 'Entrar no Discord' },
  BEHANCE: { key: 'BEHANCE', name: 'Behance', path: siBehance.path, color: '#1769FF', gradient: g('#3d86ff', '#0d55d6'), acceptsHandle: true, handlePlaceholder: 'seuusuario', urlPlaceholder: 'https://behance.net/seuusuario', prefix: '', cta: 'Ver portfólio' },
  DRIBBBLE: { key: 'DRIBBBLE', name: 'Dribbble', path: siDribbble.path, color: '#EA4C89', gradient: g('#f27aa8', '#d3326f'), acceptsHandle: true, handlePlaceholder: 'seuusuario', urlPlaceholder: 'https://dribbble.com/seuusuario', prefix: '', cta: 'Ver no Dribbble' },
  MEDIUM: { key: 'MEDIUM', name: 'Medium', path: siMedium.path, color: '#000000', gradient: g('#2e2e2e', '#000000'), dark: true, acceptsHandle: true, handlePlaceholder: 'seuusuario', urlPlaceholder: 'https://medium.com/@seuusuario', prefix: '@', cta: 'Ler no Medium' },
  SUBSTACK: { key: 'SUBSTACK', name: 'Substack', path: siSubstack.path, color: '#FF6719', gradient: g('#ff8a4c', '#e5540f'), acceptsHandle: true, handlePlaceholder: 'suanewsletter', urlPlaceholder: 'https://suanewsletter.substack.com', prefix: '', cta: 'Assinar newsletter' },
  EMAIL: { key: 'EMAIL', name: 'E-mail', path: MAIL_PATH, color: '#0066FF', gradient: g('#5ac8fa', '#007aff'), acceptsHandle: true, handlePlaceholder: 'voce@exemplo.com', urlPlaceholder: '', prefix: '', cta: 'Enviar e-mail' },
  WEBSITE: { key: 'WEBSITE', name: 'Site', path: GLOBE_PATH, color: '#34C759', gradient: g('#5e5ce6', '#3634a3'), acceptsHandle: false, handlePlaceholder: '', urlPlaceholder: 'https://seusite.com', prefix: '', cta: 'Visitar site' },
  CUSTOM: { key: 'CUSTOM', name: 'Link', path: LINK_PATH, color: '#8E8E93', gradient: g('#a2a2a8', '#636366'), acceptsHandle: false, handlePlaceholder: '', urlPlaceholder: 'https://', prefix: '', cta: 'Abrir link' },
};

export const PLATFORM_LIST: PlatformMeta[] = Object.values(PLATFORM_META);

export function platformMeta(key: Platform): PlatformMeta {
  return PLATFORM_META[key] ?? PLATFORM_META.CUSTOM;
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
