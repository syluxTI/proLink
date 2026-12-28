export const GALLERY_USAGES = ['AVATAR', 'BACKGROUND', 'HERO', 'SLOT', 'COVER', 'TRAILER'] as const;
export type GalleryUsage = (typeof GALLERY_USAGES)[number];

export const FALLBACK_BACKGROUND_STYLE = 'AURORA';

export interface UsageSnapshot {
  avatarUrls: (string | null | undefined)[];
  background: unknown;
  layout: unknown;
  coverUrls: (string | null | undefined)[];
  scripts: unknown[];
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function refersTo(url: unknown, key: string): boolean {
  return typeof url === 'string' && key.length > 0 && url.includes(key);
}

export function backgroundWithout(background: unknown, key: string): Json | null {
  if (!isObject(background) || !refersTo(background['imageUrl'], key)) return null;
  return {
    ...background,
    imageUrl: null,
    style: background['style'] === 'IMAGE' ? FALLBACK_BACKGROUND_STYLE : background['style'],
  };
}

export function layoutWithout(layout: unknown, key: string): { value: Json; usages: GalleryUsage[] } | null {
  if (!isObject(layout)) return null;
  const usages: GalleryUsage[] = [];
  const next: Json = { ...layout };
  const hero = layout['hero'];
  if (isObject(hero) && refersTo(hero['imageUrl'], key)) {
    next['hero'] = { ...hero, imageUrl: null };
    usages.push('HERO');
  }
  const slots = layout['slots'];
  if (Array.isArray(slots) && slots.some((slot) => isObject(slot) && refersTo(slot['mediaUrl'], key))) {
    next['slots'] = slots.map((slot: unknown) =>
      isObject(slot) && refersTo(slot['mediaUrl'], key) ? { ...slot, mediaUrl: null } : slot,
    );
    usages.push('SLOT');
  }
  return usages.length > 0 ? { value: next, usages } : null;
}

export function scriptWithout(script: unknown, key: string): Json | null {
  if (!isObject(script)) return null;
  const scenes = script['scenes'];
  if (!Array.isArray(scenes) || !scenes.some((scene) => isObject(scene) && refersTo(scene['media'], key))) return null;
  return {
    ...script,
    scenes: scenes.map((scene: unknown) =>
      isObject(scene) && refersTo(scene['media'], key) ? { ...scene, media: null, mediaFit: null } : scene,
    ),
  };
}

export function usagesOf(key: string, snapshot: UsageSnapshot): GalleryUsage[] {
  const usages: GalleryUsage[] = [];
  if (snapshot.avatarUrls.some((url) => refersTo(url, key))) usages.push('AVATAR');
  if (backgroundWithout(snapshot.background, key)) usages.push('BACKGROUND');
  usages.push(...(layoutWithout(snapshot.layout, key)?.usages ?? []));
  if (snapshot.coverUrls.some((url) => refersTo(url, key))) usages.push('COVER');
  if (snapshot.scripts.some((script) => scriptWithout(script, key))) usages.push('TRAILER');
  return usages;
}
