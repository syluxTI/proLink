import type { Platform } from '../api/api.types';
import { safeLink } from '../platforms/handle-url';

export type IconShape = 'ROUND' | 'SQUIRCLE' | 'SQUARE';

export type SlotSource = 'AI' | 'VIDEO' | 'IMAGE';

export interface HeroPhoto {
  imageUrl: string | null;
  scale: number;
  offsetX: number;
  offsetY: number;
  shadow: number;
}

export interface TitleStyle {
  text: string;
  preset: string;
  color: string;
  accent: string;
}

export interface SocialIcon {
  platform: Platform;
  url: string;
}

export interface IconStyle {
  background: string;
  fill: string;
  shape: IconShape;
  outline: boolean;
  items: SocialIcon[];
}

export interface MediaSlot {
  id: string;
  platform: Platform | null;
  source: SlotSource;
  mediaUrl: string | null;
  url: string | null;
}

export interface PageLayout {
  hero: HeroPhoto;
  title: TitleStyle;
  icons: IconStyle;
  slots: MediaSlot[];
}

export const ICON_SHAPES: IconShape[] = ['ROUND', 'SQUIRCLE', 'SQUARE'];

export const SLOT_SOURCES: SlotSource[] = ['AI', 'VIDEO', 'IMAGE'];

export const MAX_SLOTS = 1;

export const MAX_ICONS = 6;

const HEX = /^#[0-9a-f]{6}$/i;

function slotId(): string {
  return `slot-${Math.random().toString(36).slice(2, 10)}`;
}

export function emptySlot(): MediaSlot {
  return { id: slotId(), platform: null, source: 'AI', mediaUrl: null, url: null };
}

export function slotHasMedia(slot: MediaSlot): boolean {
  return typeof slot.mediaUrl === 'string' && slot.mediaUrl.trim().length > 0;
}

export function defaultLayout(accent: string): PageLayout {
  return {
    hero: { imageUrl: null, scale: 1, offsetX: 0, offsetY: 0, shadow: 0.4 },
    title: { text: '', preset: 'display-tight', color: '#FFFFFF', accent: accent.toUpperCase() },
    icons: { background: 'rgba(255,255,255,0.1)', fill: '#FFFFFF', shape: 'SQUIRCLE', outline: true, items: [] },
    slots: [emptySlot()],
  };
}

function hex(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX.test(value.trim()) ? value.trim().toUpperCase() : fallback;
}

function color(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (HEX.test(trimmed)) return trimmed.toUpperCase();
  if (/^rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(,\s*[\d.]+\s*)?\)$/i.test(trimmed)) return trimmed;
  return fallback;
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function normalizeLayout(value: unknown, accent: string): PageLayout {
  const base = defaultLayout(accent);
  if (!value || typeof value !== 'object') return base;
  const raw = value as Partial<PageLayout>;
  const hero = (raw.hero ?? {}) as Partial<HeroPhoto>;
  const title = (raw.title ?? {}) as Partial<TitleStyle>;
  const icons = (raw.icons ?? {}) as Partial<IconStyle>;
  const slots = Array.isArray(raw.slots) ? raw.slots : [];
  return {
    hero: {
      imageUrl: typeof hero.imageUrl === 'string' && hero.imageUrl.length > 0 ? hero.imageUrl : null,
      scale: clamp(hero.scale, 0.6, 1.8, base.hero.scale),
      offsetX: clamp(hero.offsetX, -50, 50, 0),
      offsetY: clamp(hero.offsetY, -50, 50, 0),
      shadow: clamp(hero.shadow, 0, 1, base.hero.shadow),
    },
    title: {
      text: typeof title.text === 'string' ? title.text.slice(0, 40) : '',
      preset: typeof title.preset === 'string' ? title.preset.slice(0, 40) : base.title.preset,
      color: hex(title.color, base.title.color),
      accent: hex(title.accent, base.title.accent),
    },
    icons: {
      background: color(icons.background, base.icons.background),
      fill: hex(icons.fill, base.icons.fill),
      shape: ICON_SHAPES.includes(icons.shape as IconShape) ? (icons.shape as IconShape) : base.icons.shape,
      outline: typeof icons.outline === 'boolean' ? icons.outline : base.icons.outline,
      items: Array.isArray(icons.items)
        ? icons.items
            .slice(0, MAX_ICONS)
            .filter((item): item is SocialIcon => Boolean(item && typeof item === 'object' && typeof item.platform === 'string'))
            .map((item) => ({ platform: item.platform, url: typeof item.url === 'string' ? item.url.trim().slice(0, 300) : '' }))
        : [],
    },
    slots: (slots.length > 0 ? slots : [emptySlot()]).slice(0, MAX_SLOTS).map((slot) => {
      const item = (slot ?? {}) as Partial<MediaSlot>;
      return {
        id: typeof item.id === 'string' && item.id.length > 0 ? item.id.slice(0, 40) : slotId(),
        platform: typeof item.platform === 'string' ? (item.platform as Platform) : null,
        source: SLOT_SOURCES.includes(item.source as SlotSource) ? (item.source as SlotSource) : 'AI',
        mediaUrl: typeof item.mediaUrl === 'string' && item.mediaUrl.length > 0 ? item.mediaUrl : null,
        url: safeLink(item.url),
      };
    }),
  };
}
