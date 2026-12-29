import { z } from 'zod';

export const FILM_CAMERA_MOVES = [
  'dolly-in',
  'dolly-out',
  'orbit-left',
  'orbit-right',
  'crane-up',
  'crane-down',
  'push-tilt',
  'hold',
] as const;

export const FILM_OBJECTS = ['blob', 'ribbon', 'shards', 'droplets', 'orb', 'cloth'] as const;

export const FILM_BEAT_KINDS = ['open', 'name', 'offer', 'proof', 'detail', 'close'] as const;

export const FILM_AUDIO_MOODS = ['warm', 'airy', 'driving', 'minimal', 'luxe', 'cinematic'] as const;

export const FILM_CUE_TYPES = ['whoosh', 'impact', 'shimmer', 'riser', 'click', 'sub-drop', 'stinger'] as const;

export const FILM_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export const FILM_SCALES = ['major', 'minor', 'dorian', 'lydian', 'mixolydian'] as const;

export type FilmCameraMove = (typeof FILM_CAMERA_MOVES)[number];
export type FilmObject = (typeof FILM_OBJECTS)[number];
export type FilmBeatKind = (typeof FILM_BEAT_KINDS)[number];
export type FilmAudioMood = (typeof FILM_AUDIO_MOODS)[number];
export type FilmCueType = (typeof FILM_CUE_TYPES)[number];
export type FilmNote = (typeof FILM_NOTES)[number];
export type FilmScale = (typeof FILM_SCALES)[number];

export const FILM_MIN_DURATION_MS = 6000;
export const FILM_MAX_DURATION_MS = 10000;
export const FILM_DEFAULT_DURATION_MS = 9000;

export const FILM_MIN_BEATS = 3;
export const FILM_MAX_BEATS = 6;
export const FILM_MIN_HOLD_MS = 700;
export const FILM_BEAT_CROSSFADE_MS = 400;
export const FILM_DEFAULT_HOLD_MS = 2200;

export const FILM_TEXT_MAX = 60;
export const FILM_SUB_MAX = 80;

export const FILM_MIN_BPM = 60;
export const FILM_MAX_BPM = 120;
export const FILM_DEFAULT_BPM = 84;

export const FILM_MAX_CUES = 12;
export const FILM_OPENING_WINDOW_MS = 600;

export const FilmBeatSchema = z.object({
  atMs: z.number().int().min(0).max(FILM_MAX_DURATION_MS),
  holdMs: z.number().int().min(FILM_MIN_HOLD_MS).max(FILM_MAX_DURATION_MS),
  kind: z.enum(FILM_BEAT_KINDS),
  text: z.string().max(FILM_TEXT_MAX),
  sub: z.string().max(FILM_SUB_MAX).nullable(),
  accent: z.boolean(),
});

export const FilmMotionSchema = z.object({
  camera: z.enum(FILM_CAMERA_MOVES),
  object: z.enum(FILM_OBJECTS),
  intensity: z.number().min(0).max(1),
  turbulence: z.number().min(0).max(1),
});

export const FilmAudioCueSchema = z.object({
  atMs: z.number().int().min(0).max(FILM_MAX_DURATION_MS),
  type: z.enum(FILM_CUE_TYPES),
  gain: z.number().min(0).max(1),
});

export const FilmAudioPlanSchema = z.object({
  mood: z.enum(FILM_AUDIO_MOODS),
  bpm: z.number().int().min(FILM_MIN_BPM).max(FILM_MAX_BPM),
  key: z.enum(FILM_NOTES),
  scale: z.enum(FILM_SCALES),
  cues: z.array(FilmAudioCueSchema).max(FILM_MAX_CUES),
});

export const TrailerFilmSchema = z.object({
  durationMs: z.number().int().min(FILM_MIN_DURATION_MS).max(FILM_MAX_DURATION_MS),
  beats: z.array(FilmBeatSchema).min(FILM_MIN_BEATS).max(FILM_MAX_BEATS),
  motion: FilmMotionSchema,
  audio: FilmAudioPlanSchema,
});

export type FilmBeat = z.infer<typeof FilmBeatSchema>;
export type FilmMotion = z.infer<typeof FilmMotionSchema>;
export type FilmAudioCue = z.infer<typeof FilmAudioCueSchema>;
export type FilmAudioPlan = z.infer<typeof FilmAudioPlanSchema>;
export type TrailerFilm = z.infer<typeof TrailerFilmSchema>;

export const DEFAULT_FILM_MOTION: FilmMotion = { camera: 'dolly-in', object: 'blob', intensity: 0.55, turbulence: 0.35 };

export const DEFAULT_FILM_AUDIO: Omit<FilmAudioPlan, 'cues'> = {
  mood: 'cinematic',
  bpm: FILM_DEFAULT_BPM,
  key: 'A',
  scale: 'minor',
};

export interface FallbackFilmInput {
  name?: string | null;
  handle?: string | null;
  niche?: string | null;
  offer?: string | null;
  proofText?: string | null;
  proofValue?: string | null;
  closing?: string | null;
  closingSub?: string | null;
  durationMs?: number | null;
  motion?: Partial<FilmMotion> | null;
  audio?: Partial<Omit<FilmAudioPlan, 'cues'>> | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  return Math.round(clampNumber(value, min, max, fallback));
}

function clampText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').slice(0, max);
}

function pickOption<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return typeof value === 'string' && (options as readonly string[]).includes(value) ? (value as T) : fallback;
}

function minimalBeats(): FilmBeat[] {
  return [
    { atMs: 0, holdMs: 2600, kind: 'open', text: 'Olhe de perto', sub: null, accent: true },
    { atMs: 3000, holdMs: 2600, kind: 'offer', text: 'Feito com cuidado', sub: null, accent: false },
    { atMs: 6000, holdMs: 2600, kind: 'close', text: 'Toque para ver', sub: null, accent: true },
  ];
}

function lastThirdStart(durationMs: number): number {
  return durationMs - Math.floor(durationMs / 3);
}

export function filmTotalMs(film: TrailerFilm): number {
  const beatEnd = film.beats.reduce((total, beat) => Math.max(total, beat.atMs + beat.holdMs), 0);
  const cueEnd = film.audio.cues.reduce((total, cue) => Math.max(total, cue.atMs), 0);
  return Math.max(film.durationMs, beatEnd, cueEnd);
}

export function sanitizeFilm(input: unknown, durationCapMs: number = FILM_MAX_DURATION_MS): TrailerFilm {
  const cap = clampInt(durationCapMs, FILM_MIN_DURATION_MS, FILM_MAX_DURATION_MS, FILM_MAX_DURATION_MS);
  const raw = isRecord(input) ? input : {};
  const durationMs = clampInt(raw.durationMs, FILM_MIN_DURATION_MS, cap, Math.min(FILM_DEFAULT_DURATION_MS, cap));

  const rawBeats = Array.isArray(raw.beats) ? raw.beats : [];
  const parsed: FilmBeat[] = [];
  rawBeats.forEach((entry, index) => {
    if (!isRecord(entry)) return;
    const atMs = clampInt(entry.atMs, 0, FILM_MAX_DURATION_MS, 0);
    if (atMs >= durationMs) return;
    const text = clampText(entry.text, FILM_TEXT_MAX);
    if (!text) return;
    const sub = clampText(entry.sub, FILM_SUB_MAX);
    parsed.push({
      atMs,
      holdMs: clampInt(entry.holdMs, FILM_MIN_HOLD_MS, FILM_MAX_DURATION_MS, FILM_DEFAULT_HOLD_MS),
      kind: pickOption(entry.kind, FILM_BEAT_KINDS, FILM_BEAT_KINDS[index % FILM_BEAT_KINDS.length]!),
      text,
      sub: sub || null,
      accent: entry.accent === true,
    });
  });

  parsed.sort((a, b) => a.atMs - b.atMs);
  const beats = parsed.slice(0, FILM_MAX_BEATS);
  if (beats.length === 0) beats.push(...minimalBeats());
  for (let index = 0; beats.length < FILM_MIN_BEATS; index++) {
    const source = beats[index % beats.length]!;
    beats.push({ ...source, kind: index === 0 ? 'detail' : 'close', accent: false });
  }

  const minGap = FILM_MIN_HOLD_MS - FILM_BEAT_CROSSFADE_MS;
  beats[0] = { ...beats[0]!, atMs: 0 };
  for (let index = 1; index < beats.length; index++) {
    const previous = beats[index - 1]!;
    beats[index] = { ...beats[index]!, atMs: Math.max(beats[index]!.atMs, previous.atMs + minGap) };
  }
  const latestStart = durationMs - FILM_MIN_HOLD_MS;
  if (beats[beats.length - 1]!.atMs > latestStart) {
    const step = Math.floor(latestStart / Math.max(1, beats.length - 1));
    for (let index = 0; index < beats.length; index++) beats[index] = { ...beats[index]!, atMs: index * step };
  }
  for (let index = 0; index < beats.length; index++) {
    const beat = beats[index]!;
    const next = beats[index + 1];
    const ceiling = next ? next.atMs + FILM_BEAT_CROSSFADE_MS - beat.atMs : durationMs - beat.atMs;
    const maxHold = Math.max(FILM_MIN_HOLD_MS, ceiling);
    beats[index] = { ...beat, holdMs: clampInt(beat.holdMs, FILM_MIN_HOLD_MS, maxHold, Math.min(FILM_DEFAULT_HOLD_MS, maxHold)) };
  }

  const rawMotion = isRecord(raw.motion) ? raw.motion : {};
  const motion: FilmMotion = {
    camera: pickOption(rawMotion.camera, FILM_CAMERA_MOVES, DEFAULT_FILM_MOTION.camera),
    object: pickOption(rawMotion.object, FILM_OBJECTS, DEFAULT_FILM_MOTION.object),
    intensity: clampNumber(rawMotion.intensity, 0, 1, DEFAULT_FILM_MOTION.intensity),
    turbulence: clampNumber(rawMotion.turbulence, 0, 1, DEFAULT_FILM_MOTION.turbulence),
  };

  const rawAudio = isRecord(raw.audio) ? raw.audio : {};
  const rawCues = Array.isArray(rawAudio.cues) ? rawAudio.cues : [];
  let cues: FilmAudioCue[] = [];
  for (const entry of rawCues) {
    if (!isRecord(entry)) continue;
    const atMs = clampInt(entry.atMs, 0, FILM_MAX_DURATION_MS, 0);
    if (atMs >= durationMs) continue;
    cues.push({
      atMs,
      type: pickOption(entry.type, FILM_CUE_TYPES, 'whoosh'),
      gain: clampNumber(entry.gain, 0, 1, 0.6),
    });
  }
  cues.sort((a, b) => a.atMs - b.atMs);

  const closeFrom = lastThirdStart(durationMs);
  const isOpening = (cue: FilmAudioCue) => cue.atMs <= FILM_OPENING_WINDOW_MS;
  const isClosing = (cue: FilmAudioCue) => cue.atMs >= closeFrom && (cue.type === 'impact' || cue.type === 'stinger');
  const openingIndex = cues.findIndex(isOpening);
  let closingIndex = -1;
  for (let index = cues.length - 1; index >= 0; index--) {
    if (isClosing(cues[index]!)) {
      closingIndex = index;
      break;
    }
  }
  const missing = (openingIndex === -1 ? 1 : 0) + (closingIndex === -1 ? 1 : 0);
  const budget = Math.max(1, FILM_MAX_CUES - missing);
  if (cues.length > budget) {
    const keep = new Set<number>();
    if (openingIndex >= 0) keep.add(openingIndex);
    if (closingIndex >= 0) keep.add(closingIndex);
    for (let index = 0; index < cues.length && keep.size < budget; index++) keep.add(index);
    cues = [...keep].sort((a, b) => a - b).map((index) => cues[index]!);
  }
  if (openingIndex === -1) cues.push({ atMs: 0, type: 'riser', gain: 0.55 });
  if (closingIndex === -1) {
    const atMs = Math.max(closeFrom, durationMs - 600);
    cues.push({ atMs: Math.min(atMs, durationMs - 1), type: 'impact', gain: 0.9 });
  }
  cues.sort((a, b) => a.atMs - b.atMs);

  return {
    durationMs,
    beats,
    motion,
    audio: {
      mood: pickOption(rawAudio.mood, FILM_AUDIO_MOODS, DEFAULT_FILM_AUDIO.mood),
      bpm: clampInt(rawAudio.bpm, FILM_MIN_BPM, FILM_MAX_BPM, DEFAULT_FILM_AUDIO.bpm),
      key: pickOption(rawAudio.key, FILM_NOTES, DEFAULT_FILM_AUDIO.key),
      scale: pickOption(rawAudio.scale, FILM_SCALES, DEFAULT_FILM_AUDIO.scale),
      cues: cues.slice(0, FILM_MAX_CUES),
    },
  };
}

export function fallbackFilm(input: FallbackFilmInput = {}): TrailerFilm {
  const durationMs = clampInt(input.durationMs, FILM_MIN_DURATION_MS, FILM_MAX_DURATION_MS, FILM_DEFAULT_DURATION_MS);
  const name = clampText(input.name, FILM_TEXT_MAX);
  const niche = clampText(input.niche, FILM_TEXT_MAX);
  const offer = clampText(input.offer, FILM_TEXT_MAX);
  const proofText = clampText(input.proofText, FILM_TEXT_MAX);
  const proofValue = clampText(input.proofValue, FILM_TEXT_MAX);
  const closing = clampText(input.closing, FILM_TEXT_MAX) || 'Toque para ver';
  const handle = clampText(input.handle, FILM_SUB_MAX);

  const draft: Array<Pick<FilmBeat, 'kind' | 'text' | 'sub' | 'accent'>> = [];
  const push = (kind: FilmBeatKind, text: string, sub: string | null, accent: boolean) => {
    if (!text) return;
    if (draft.some((beat) => beat.text.toLowerCase() === text.toLowerCase())) return;
    draft.push({ kind, text, sub: sub || null, accent });
  };
  push('name', name, handle || niche || null, true);
  push('offer', niche, null, false);
  push('detail', offer, null, false);
  if (proofValue) push('proof', proofValue, proofText || null, true);
  push('close', closing, clampText(input.closingSub, FILM_SUB_MAX) || handle || null, true);
  if (draft.length === 0) {
    for (const beat of minimalBeats()) push(beat.kind, beat.text, beat.sub, beat.accent);
  }

  const beats = draft.slice(0, FILM_MAX_BEATS);
  const slot = Math.floor(durationMs / beats.length);
  const timed = beats.map((beat, index) => ({
    ...beat,
    atMs: index * slot,
    holdMs: Math.max(FILM_MIN_HOLD_MS, slot + FILM_BEAT_CROSSFADE_MS),
  }));

  const cues: FilmAudioCue[] = [{ atMs: 0, type: 'riser', gain: 0.5 }];
  timed.forEach((beat, index) => {
    if (index === 0) return;
    if (index === timed.length - 1) cues.push({ atMs: beat.atMs, type: 'impact', gain: 0.85 });
    else cues.push({ atMs: beat.atMs, type: beat.accent ? 'shimmer' : 'whoosh', gain: 0.6 });
  });
  cues.push({ atMs: Math.max(0, durationMs - 500), type: 'stinger', gain: 0.9 });

  return sanitizeFilm(
    {
      durationMs,
      beats: timed,
      motion: { ...DEFAULT_FILM_MOTION, ...input.motion },
      audio: { ...DEFAULT_FILM_AUDIO, ...input.audio, cues },
    },
    durationMs,
  );
}
