import type { Platform } from '../api/api.types';
import { platformMeta } from './platforms';

const LINK = /^(https?:\/\/[^\s/]+\.[^\s]+|mailto:[^\s@]+@[^\s@]+\.[^\s@]+)$/i;

export function wantsHandle(platform: Platform): boolean {
  const meta = platformMeta(platform);
  if (!meta.acceptsHandle) return false;
  return meta.key === 'EMAIL' || Boolean(meta.urlTemplate?.includes('{handle}'));
}

export function handlePrefix(platform: Platform): string {
  const meta = platformMeta(platform);
  if (meta.key === 'EMAIL') return '';
  const template = meta.urlTemplate;
  if (!template || !template.includes('{handle}')) return meta.prefix;
  const head = template.split('{handle}')[0] ?? '';
  return head.replace(/^https?:\/\//i, '').replace(/^www\./i, '') || meta.prefix;
}

export function buildHandleUrl(platform: Platform, handle: string): string {
  const meta = platformMeta(platform);
  const clean = handle.trim().replace(/^@+/, '').replace(/^\/+/, '');
  if (platform === 'EMAIL') return `mailto:${clean}`;
  if (!meta.urlTemplate) return clean;
  return meta.urlTemplate.replace('{handle}', clean);
}

export function handleFromUrl(platform: Platform, url: string): string {
  if (platform === 'EMAIL') return url.replace(/^mailto:/i, '');
  const template = platformMeta(platform).urlTemplate;
  if (!template || !template.includes('{handle}') || !url.trim()) return '';
  const [head, tail] = template.split('{handle}');
  const bare = url.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  const headBare = (head ?? '').replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  if (headBare && !bare.toLowerCase().startsWith(headBare.toLowerCase())) return '';
  let value = bare.slice(headBare.length);
  if (tail && value.toLowerCase().endsWith(tail.toLowerCase())) value = value.slice(0, value.length - tail.length);
  return value.replace(/^@/, '').replace(/^\/+/, '').replace(/\/+$/, '');
}

export function safeLink(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text || text.length > 300) return null;
  const full = /^(https?:\/\/|mailto:)/i.test(text) ? text : `https://${text}`;
  return LINK.test(full) ? full : null;
}

export function linkFromInput(platform: Platform, text: string): string | null {
  const clean = text.trim();
  if (!clean) return null;
  if (!wantsHandle(platform)) return safeLink(clean);
  if (/\s/.test(clean)) return null;
  return safeLink(buildHandleUrl(platform, clean));
}

export function inputFromLink(platform: Platform, url: string | null): string {
  if (!url) return '';
  return wantsHandle(platform) ? handleFromUrl(platform, url) : url;
}
