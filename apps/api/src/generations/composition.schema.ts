import { z } from 'zod';
import type { ProfileAnalysis } from './profile-insight.schema.js';

export const COMPOSITION_MOODS = ['bold', 'calm', 'playful', 'elegant', 'tech', 'warm'] as const;
export const COMPOSITION_LAYOUTS = ['stack', 'split', 'frame', 'banner', 'grid'] as const;
export const BACKGROUND_KINDS = ['solid', 'linear', 'radial'] as const;
export const SHAPE_KINDS = ['circle', 'ring', 'bar', 'triangle', 'arc', 'dots'] as const;

export const CompositionBackgroundSchema = z.object({
  kind: z.enum(BACKGROUND_KINDS),
  angle: z.number(),
  colorIndex: z.number(),
  accentIndex: z.number(),
});

export const CompositionShapeSchema = z.object({
  kind: z.enum(SHAPE_KINDS),
  x: z.number(),
  y: z.number(),
  size: z.number(),
  rotation: z.number(),
  colorIndex: z.number(),
  opacity: z.number(),
});

export const ImageCompositionSchema = z.object({
  mood: z.enum(COMPOSITION_MOODS),
  layout: z.enum(COMPOSITION_LAYOUTS),
  palette: z.array(z.string()),
  background: CompositionBackgroundSchema,
  kicker: z.string().nullable(),
  headline: z.string(),
  subhead: z.string().nullable(),
  badge: z.string().nullable(),
  shapes: z.array(CompositionShapeSchema),
  texture: z.boolean(),
});

export type ImageComposition = z.infer<typeof ImageCompositionSchema>;
export type CompositionShape = z.infer<typeof CompositionShapeSchema>;
export type CompositionBackground = z.infer<typeof CompositionBackgroundSchema>;

export const MAX_SHAPES = 10;
export const MAX_PALETTE = 5;
export const MIN_PALETTE = 2;
export const HEADLINE_MAX = 36;
export const SUBHEAD_MAX = 72;
export const KICKER_MAX = 24;
export const BADGE_MAX = 16;

export const FALLBACK_PALETTE = ['#101014', '#F5F3EF', '#6C63FF'] as const;

const HEX = /^#[0-9a-fA-F]{6}$/;
const UNSAFE_MARKUP = /[<>&"'`\\{}$]/g;

export class CompositionRejectedError extends Error {}

function printable(value: string): string {
  let text = '';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    const invisible =
      code < 0x20 ||
      (code >= 0x7f && code <= 0x9f) ||
      (code >= 0x200b && code <= 0x200f) ||
      code === 0x2028 ||
      code === 0x2029 ||
      code === 0xfeff;
    text += invisible ? ' ' : char;
  }
  return text;
}

function clean(value: string | null | undefined, max: number): string {
  if (typeof value !== 'string') return '';
  return printable(value).replace(UNSAFE_MARKUP, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
}

function nullable(value: string | null | undefined, max: number): string | null {
  const text = clean(value, max);
  return text.length > 0 ? text : null;
}

function number(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function paletteOf(values: unknown, fallback: readonly string[]): string[] {
  const source = Array.isArray(values) ? values : [];
  const hex = source
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.trim().toUpperCase())
    .filter((value) => HEX.test(value));
  const unique = [...new Set(hex)].slice(0, MAX_PALETTE);
  if (unique.length >= MIN_PALETTE) return unique;
  const merged = [...new Set([...unique, ...fallback.map((value) => value.toUpperCase())])];
  return merged.slice(0, MAX_PALETTE);
}

function shapeOf(shape: CompositionShape, paletteSize: number): CompositionShape {
  return {
    kind: shape.kind,
    x: round(number(shape.x, 0, 100, 50), 2),
    y: round(number(shape.y, 0, 100, 50), 2),
    size: round(number(shape.size, 2, 90, 20), 2),
    rotation: round(number(shape.rotation, -180, 180, 0), 2),
    colorIndex: Math.min(paletteSize - 1, Math.max(0, Math.trunc(number(shape.colorIndex, 0, MAX_PALETTE, 0)))),
    opacity: round(number(shape.opacity, 0.05, 1, 0.6), 2),
  };
}

export function sanitizeComposition(
  input: ImageComposition,
  fallbackPalette: readonly string[] = FALLBACK_PALETTE,
): ImageComposition {
  const palette = paletteOf(input.palette, fallbackPalette.length >= MIN_PALETTE ? fallbackPalette : FALLBACK_PALETTE);
  if (palette.length < MIN_PALETTE) {
    throw new CompositionRejectedError('a composição não trouxe cores utilizáveis');
  }
  const headline = clean(input.headline, HEADLINE_MAX);
  if (headline.length === 0) {
    throw new CompositionRejectedError('a composição veio sem título legível');
  }
  const shapes = (Array.isArray(input.shapes) ? input.shapes : [])
    .slice(0, MAX_SHAPES)
    .map((shape) => shapeOf(shape, palette.length));
  return {
    mood: input.mood,
    layout: input.layout,
    palette,
    background: {
      kind: input.background.kind,
      angle: round(number(input.background.angle, 0, 360, 135), 1),
      colorIndex: Math.min(palette.length - 1, Math.max(0, Math.trunc(number(input.background.colorIndex, 0, MAX_PALETTE, 0)))),
      accentIndex: Math.min(palette.length - 1, Math.max(0, Math.trunc(number(input.background.accentIndex, 0, MAX_PALETTE, 1)))),
    },
    kicker: nullable(input.kicker, KICKER_MAX),
    headline,
    subhead: nullable(input.subhead, SUBHEAD_MAX),
    badge: nullable(input.badge, BADGE_MAX),
    shapes,
    texture: input.texture === true,
  };
}

const MOOD_BY_TONE: readonly { pattern: RegExp; mood: ImageComposition['mood'] }[] = [
  { pattern: /tecn|tech|dev|código|codigo|dados|software|startup/i, mood: 'tech' },
  { pattern: /divertid|descontra|bem.?humorad|lúdic|ludic|jovem/i, mood: 'playful' },
  { pattern: /calm|sereno|minimal|suave|leve|tranquil/i, mood: 'calm' },
  { pattern: /sofistica|elegan|luxo|premium|refinad/i, mood: 'elegant' },
  { pattern: /acolhedor|afetiv|caseir|artesan|quente|próxim|proxim/i, mood: 'warm' },
];

function moodFor(analysis: ProfileAnalysis | null): ImageComposition['mood'] {
  const haystack = [analysis?.toneOfVoice, analysis?.visualIdentity, analysis?.niche].filter(Boolean).join(' ');
  return MOOD_BY_TONE.find((entry) => entry.pattern.test(haystack))?.mood ?? 'bold';
}

const LAYOUT_BY_MOOD: Record<ImageComposition['mood'], ImageComposition['layout']> = {
  bold: 'stack',
  calm: 'frame',
  playful: 'grid',
  elegant: 'banner',
  tech: 'split',
  warm: 'stack',
};

export function localComposition(analysis: ProfileAnalysis | null, fallbackPalette: readonly string[] = FALLBACK_PALETTE): ImageComposition {
  const mood = moodFor(analysis);
  const palette = paletteOf(analysis?.palette ?? [], fallbackPalette);
  const headline = clean(analysis?.niche || analysis?.positioning || 'LoopGate', HEADLINE_MAX) || 'LoopGate';
  const subhead = nullable(analysis?.valueProposition ?? analysis?.summary ?? null, SUBHEAD_MAX);
  const kicker = nullable(analysis?.audience ?? null, KICKER_MAX);
  const badge = nullable(analysis?.formats?.[0] ?? null, BADGE_MAX);
  const shapes: CompositionShape[] = [
    { kind: 'circle', x: 78, y: 18, size: 46, rotation: 0, colorIndex: Math.min(2, palette.length - 1), opacity: 0.35 },
    { kind: 'ring', x: 18, y: 76, size: 38, rotation: 0, colorIndex: Math.min(1, palette.length - 1), opacity: 0.3 },
    { kind: 'bar', x: 50, y: 52, size: 72, rotation: 0, colorIndex: Math.min(1, palette.length - 1), opacity: 0.18 },
    { kind: 'dots', x: 24, y: 24, size: 26, rotation: 0, colorIndex: Math.min(2, palette.length - 1), opacity: 0.25 },
  ];
  return sanitizeComposition(
    {
      mood,
      layout: LAYOUT_BY_MOOD[mood],
      palette,
      background: { kind: 'linear', angle: 145, colorIndex: 0, accentIndex: Math.min(1, palette.length - 1) },
      kicker,
      headline,
      subhead,
      badge,
      shapes,
      texture: true,
    },
    palette,
  );
}
