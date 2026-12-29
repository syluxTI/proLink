import { z } from 'zod';
import { FILM_MAX_DURATION_MS, TrailerFilmSchema, fallbackFilm, sanitizeFilm } from './film.schema.js';

export const TRAILER_MOODS = ['bold', 'calm', 'playful', 'elegant', 'tech', 'warm', 'hype'] as const;
export const SCENE_KINDS = ['title', 'statement', 'list', 'stat', 'quote', 'cta'] as const;
export const MEDIA_FITS = ['cover', 'contain'] as const;
export const TRAILER_TYPEFACES = [
  'geometric',
  'grotesk',
  'editorial',
  'serif',
  'mono',
  'rounded',
  'condensed',
  'handwritten',
  'luxury',
] as const;

export const TrailerSceneSchema = z.object({
  kind: z.enum(SCENE_KINDS),
  text: z.string(),
  sub: z.string().nullable(),
  items: z.array(z.string()).nullable(),
  value: z.string().nullable(),
  emoji: z.string().nullable(),
  media: z.string().nullable().default(null),
  mediaFit: z.enum(MEDIA_FITS).nullable().default(null),
  durationMs: z.number(),
});

export const TrailerScriptSchema = z.object({
  mood: z.enum(TRAILER_MOODS),
  typeface: z.enum(TRAILER_TYPEFACES).optional(),
  palette: z.array(z.string()),
  headline: z.string(),
  tagline: z.string(),
  scenes: z.array(TrailerSceneSchema),
  hashtags: z.array(z.string()),
  film: TrailerFilmSchema.nullable().optional(),
});

export type TrailerScript = z.infer<typeof TrailerScriptSchema>;
export type TrailerScene = z.infer<typeof TrailerSceneSchema>;
export type TrailerMediaFit = (typeof MEDIA_FITS)[number];
export type TrailerMood = (typeof TRAILER_MOODS)[number];
export type TrailerTypeface = (typeof TRAILER_TYPEFACES)[number];

export const DEFAULT_TRAILER_TYPEFACE: TrailerTypeface = 'grotesk';

export const TYPEFACE_BY_MOOD: Record<TrailerMood, TrailerTypeface> = {
  hype: 'condensed',
  bold: 'geometric',
  tech: 'mono',
  elegant: 'serif',
  calm: 'grotesk',
  warm: 'rounded',
  playful: 'rounded',
};

export function isTrailerTypeface(value: unknown): value is TrailerTypeface {
  return typeof value === 'string' && (TRAILER_TYPEFACES as readonly string[]).includes(value);
}

export function resolveTypeface(value: unknown, mood: TrailerMood): TrailerTypeface {
  if (isTrailerTypeface(value)) return value;
  return TYPEFACE_BY_MOOD[mood] ?? DEFAULT_TRAILER_TYPEFACE;
}

export const MEDIA_URL_MAX_LENGTH = 2048;

const MEDIA_PATH_BASE = 'https://media.invalid';
const MEDIA_PATH_ORIGIN = new URL(MEDIA_PATH_BASE).origin;

export function sanitizeMediaUrl(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MEDIA_URL_MAX_LENGTH) return null;
  const isPath = trimmed.startsWith('/');
  let parsed: URL;
  try {
    parsed = isPath ? new URL(trimmed, MEDIA_PATH_BASE) : new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (isPath) {
    if (parsed.origin !== MEDIA_PATH_ORIGIN) return null;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  }
  return parsed.href;
}

export const TRAILER_DURATION_TARGETS = ['bumper', 'nonskippable', 'ctv'] as const;
export type TrailerDurationTarget = (typeof TRAILER_DURATION_TARGETS)[number];

export const TRAILER_TARGET_MS: Record<TrailerDurationTarget, number> = {
  bumper: 6000,
  nonskippable: 15000,
  ctv: 30000,
};

export const DEFAULT_TRAILER_DURATION_TARGET: TrailerDurationTarget = 'nonskippable';
export const DEFAULT_MIN_SCENE_MS = 500;

export const MIN_TRAILER_SCENES = 4;
export const ABSOLUTE_MIN_SCENE_MS = 250;

export const STANDARD_MIN_SCENE_MS = 1200;
export const HYPE_MIN_SCENE_MS = 500;

export interface TrailerDurationOptions {
  target?: TrailerDurationTarget;
  minSceneMs?: number;
}

export function trailerTotalMs(script: TrailerScript): number {
  return script.scenes.reduce((total, scene) => total + scene.durationMs, 0);
}

export function minSceneMsForScript(script: TrailerScript): number {
  return script.mood === 'hype' ? HYPE_MIN_SCENE_MS : STANDARD_MIN_SCENE_MS;
}

export function trailerDurationTargetFor(script: TrailerScript): TrailerDurationTarget {
  const totalMs = trailerTotalMs(script);
  return TRAILER_DURATION_TARGETS.find((target) => TRAILER_TARGET_MS[target] === totalMs) ?? DEFAULT_TRAILER_DURATION_TARGET;
}

export function trailerDurationOptionsFor(script: TrailerScript): Required<TrailerDurationOptions> {
  return { target: trailerDurationTargetFor(script), minSceneMs: minSceneMsForScript(script) };
}

export function normalizeStoredTrailer(script: TrailerScript): TrailerScript {
  return normalizeTrailerDuration(script, trailerDurationOptionsFor(script));
}

function reduceScenes(scenes: TrailerScene[], limit: number, floorCount = MIN_TRAILER_SCENES): TrailerScene[] {
  const effective = Math.max(limit, Math.min(floorCount, scenes.length));
  if (effective >= scenes.length) return scenes;
  if (effective <= 1) return [scenes[0]!];
  const keep = new Set<number>([0, scenes.length - 1]);
  const middle = scenes
    .map((scene, index) => ({ index, durationMs: scene.durationMs }))
    .slice(1, -1)
    .sort((a, b) => b.durationMs - a.durationMs || a.index - b.index);
  for (const candidate of middle) {
    if (keep.size >= effective) break;
    keep.add(candidate.index);
  }
  return [...keep].sort((a, b) => a - b).map((index) => scenes[index]!);
}

function distributeDuration(weights: number[], totalMs: number, minSceneMs: number): number[] {
  const count = weights.length;
  const pinned = Array.from({ length: count }, () => false);
  const exact = Array.from({ length: count }, () => 0);
  for (let pass = 0; pass <= count; pass++) {
    const pinnedCount = pinned.reduce((total, value) => total + (value ? 1 : 0), 0);
    const budget = Math.max(0, totalMs - pinnedCount * minSceneMs);
    const openCount = count - pinnedCount;
    const openWeight = weights.reduce((total, weight, index) => (pinned[index] ? total : total + weight), 0);
    for (let index = 0; index < count; index++) {
      if (pinned[index] || openCount === 0) exact[index] = minSceneMs;
      else exact[index] = openWeight > 0 ? (budget * weights[index]!) / openWeight : budget / openCount;
    }
    const starved = exact.findIndex((value, index) => !pinned[index] && value < minSceneMs);
    if (starved === -1) break;
    pinned[starved] = true;
  }
  const durations = exact.map((value) => Math.floor(value));
  const order = exact
    .map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((a, b) => b.frac - a.frac || a.index - b.index);
  let rest = totalMs - durations.reduce((total, value) => total + value, 0);
  for (let step = 0; rest > 0; step++, rest--) {
    const target = order[step % count]!.index;
    durations[target] = durations[target]! + 1;
  }
  return durations;
}

export function normalizeTrailerDuration(input: TrailerScript, options: TrailerDurationOptions = {}): TrailerScript {
  if (input.scenes.length === 0) return input;
  const totalMs = TRAILER_TARGET_MS[options.target ?? DEFAULT_TRAILER_DURATION_TARGET];
  const requestedMinSceneMs = Math.max(1, Math.round(options.minSceneMs ?? DEFAULT_MIN_SCENE_MS));
  const capacity = Math.max(1, Math.floor(totalMs / requestedMinSceneMs));
  const floorCount = Math.min(MIN_TRAILER_SCENES, Math.max(1, Math.floor(totalMs / ABSOLUTE_MIN_SCENE_MS)));
  const scenes = reduceScenes(input.scenes, capacity, floorCount);
  const minSceneMs = Math.max(1, Math.min(requestedMinSceneMs, Math.floor(totalMs / scenes.length)));
  const durations = distributeDuration(
    scenes.map((scene) => (Number.isFinite(scene.durationMs) && scene.durationMs > 0 ? scene.durationMs : 0)),
    totalMs,
    minSceneMs,
  );
  return { ...input, scenes: scenes.map((scene, index) => ({ ...scene, durationMs: durations[index]! })) };
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export type TrailerFilmPolicy = 'require' | 'strip';

function resolveFilm(input: TrailerScript, scenes: TrailerScene[], policy: TrailerFilmPolicy) {
  if (policy !== 'require') return null;
  const candidate = input.film;
  if (candidate && Array.isArray(candidate.beats) && candidate.beats.length > 0) {
    return sanitizeFilm(candidate, FILM_MAX_DURATION_MS);
  }
  const closing = [...scenes].reverse().find((scene) => scene.kind === 'cta');
  return fallbackFilm({
    name: input.headline,
    niche: input.tagline,
    closing: closing?.text ?? null,
    closingSub: closing?.sub ?? null,
  });
}

export function sanitizeTrailer(
  input: TrailerScript,
  fallbackPalette: string[],
  options: {
    maxScenes?: number;
    minDuration?: number;
    allowedMedia?: readonly string[];
    film?: TrailerFilmPolicy;
  } & TrailerDurationOptions = {},
): TrailerScript {
  const maxScenes = options.maxScenes ?? 7;
  const minDuration = options.minDuration ?? 1800;
  const allowedMedia = options.allowedMedia
    ? new Set(options.allowedMedia.map((url) => sanitizeMediaUrl(url)).filter((url): url is string => url !== null))
    : null;
  const clamp = (value: string, max: number) => value.trim().replace(/\s+/g, ' ').slice(0, max);
  const palette = input.palette.filter((c) => HEX.test(c)).slice(0, 3);
  const scenes: TrailerScene[] = input.scenes.slice(0, maxScenes).map((scene) => {
    const candidate = sanitizeMediaUrl(scene.media);
    const media = candidate && (allowedMedia === null || allowedMedia.has(candidate)) ? candidate : null;
    return {
      kind: scene.kind,
      text: clamp(scene.text, scene.kind === 'quote' ? 140 : 60),
      sub: scene.sub ? clamp(scene.sub, 80) : null,
      items: scene.items ? scene.items.slice(0, 4).map((i) => clamp(i, 28)) : null,
      value: scene.value ? clamp(scene.value, 12) : null,
      emoji: scene.emoji ? Array.from(scene.emoji.trim()).slice(0, 2).join('') : null,
      media,
      mediaFit: media ? (scene.mediaFit === 'contain' ? 'contain' : 'cover') : null,
      durationMs: Math.min(6000, Math.max(minDuration, Math.round(scene.durationMs || 2600))),
    };
  });
  if (scenes.length < MIN_TRAILER_SCENES) {
    const used = new Set(scenes.map((scene) => scene.text.toLowerCase()).filter(Boolean));
    const fillers: Array<Pick<TrailerScene, 'kind' | 'text'>> = [
      { kind: 'statement', text: clamp(input.headline, 60) },
      { kind: 'statement', text: clamp(input.tagline, 60) },
      { kind: 'cta', text: 'Ver mais' },
      { kind: 'cta', text: 'Toque para abrir' },
    ];
    const fillerIndex = () => (scenes[scenes.length - 1]?.kind === 'cta' ? scenes.length - 1 : scenes.length);
    for (const filler of fillers) {
      if (scenes.length >= MIN_TRAILER_SCENES) break;
      const key = filler.text.toLowerCase();
      if (!key || used.has(key)) continue;
      used.add(key);
      scenes.splice(fillerIndex(), 0, { ...filler, sub: null, items: null, value: null, emoji: null, media: null, mediaFit: null, durationMs: 2400 });
    }
    while (scenes.length < MIN_TRAILER_SCENES) {
      scenes.splice(fillerIndex(), 0, { kind: 'cta', text: 'Ver mais', sub: null, items: null, value: null, emoji: null, media: null, mediaFit: null, durationMs: 2400 });
    }
  }
  return normalizeTrailerDuration(
    {
      mood: input.mood,
      typeface: resolveTypeface(input.typeface, input.mood),
      palette: palette.length >= 2 ? palette : fallbackPalette,
      headline: clamp(input.headline, 40),
      tagline: clamp(input.tagline, 80),
      scenes,
      hashtags: input.hashtags.slice(0, 5).map((h) => clamp(h.replace(/^#/, ''), 24)).filter(Boolean),
      film: resolveFilm(input, scenes, options.film ?? 'strip'),
    },
    { target: options.target, minSceneMs: options.minSceneMs },
  );
}
