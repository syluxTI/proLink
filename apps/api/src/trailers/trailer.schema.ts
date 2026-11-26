import { z } from 'zod';

export const TRAILER_MOODS = ['bold', 'calm', 'playful', 'elegant', 'tech', 'warm', 'hype'] as const;
export const SCENE_KINDS = ['title', 'statement', 'list', 'stat', 'quote', 'cta'] as const;

export const TrailerSceneSchema = z.object({
  kind: z.enum(SCENE_KINDS),
  text: z.string(),
  sub: z.string().nullable(),
  items: z.array(z.string()).nullable(),
  value: z.string().nullable(),
  emoji: z.string().nullable(),
  durationMs: z.number(),
});

export const TrailerScriptSchema = z.object({
  mood: z.enum(TRAILER_MOODS),
  palette: z.array(z.string()),
  headline: z.string(),
  tagline: z.string(),
  scenes: z.array(TrailerSceneSchema),
  hashtags: z.array(z.string()),
});

export type TrailerScript = z.infer<typeof TrailerScriptSchema>;
export type TrailerScene = z.infer<typeof TrailerSceneSchema>;

const HEX = /^#[0-9a-fA-F]{6}$/;

export function sanitizeTrailer(input: TrailerScript, fallbackPalette: string[], options: { maxScenes?: number; minDuration?: number } = {}): TrailerScript {
  const maxScenes = options.maxScenes ?? 7;
  const minDuration = options.minDuration ?? 1800;
  const clamp = (value: string, max: number) => value.trim().replace(/\s+/g, ' ').slice(0, max);
  const palette = input.palette.filter((c) => HEX.test(c)).slice(0, 3);
  const scenes = input.scenes.slice(0, maxScenes).map((scene) => ({
    kind: scene.kind,
    text: clamp(scene.text, scene.kind === 'quote' ? 140 : 60),
    sub: scene.sub ? clamp(scene.sub, 80) : null,
    items: scene.items ? scene.items.slice(0, 4).map((i) => clamp(i, 28)) : null,
    value: scene.value ? clamp(scene.value, 12) : null,
    emoji: scene.emoji ? Array.from(scene.emoji.trim()).slice(0, 2).join('') : null,
    durationMs: Math.min(6000, Math.max(minDuration, Math.round(scene.durationMs || 2600))),
  }));
  while (scenes.length < 3) {
    scenes.push({ kind: 'cta', text: 'Ver mais', sub: null, items: null, value: null, emoji: null, durationMs: 2400 });
  }
  return {
    mood: input.mood,
    palette: palette.length >= 2 ? palette : fallbackPalette,
    headline: clamp(input.headline, 40),
    tagline: clamp(input.tagline, 80),
    scenes,
    hashtags: input.hashtags.slice(0, 5).map((h) => clamp(h.replace(/^#/, ''), 24)).filter(Boolean),
  };
}
