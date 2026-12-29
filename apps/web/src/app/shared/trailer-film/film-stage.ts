import type { FilmBeat, FilmCameraMove, FilmObject } from '../../core/api/film.types';

const TAU = Math.PI * 2;

export const FILM_BEAT_IN_MS = 520;
export const FILM_BEAT_OUT_MS = 460;

export interface FilmCameraState {
  x: number;
  y: number;
  z: number;
  lookY: number;
  fov: number;
  roll: number;
}

export interface FilmObjectState {
  spin: number;
  wobble: number;
  breathe: number;
  drift: number;
}

export type FilmBeatPhase = 'in' | 'hold' | 'out';

export interface FilmBeatSlot {
  beat: FilmBeat;
  index: number;
  phase: FilmBeatPhase;
  t: number;
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function easeInOutSine(t: number): number {
  return 0.5 - Math.cos(Math.PI * clamp01(t)) / 2;
}

export function easeOutExpo(t: number): number {
  const x = clamp01(t);
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

function hash(seed: number, step: number): number {
  let h = Math.imul(step ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((seed | 0) + 0x165667b1, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2545f491);
  h ^= h >>> 13;
  h = Math.imul(h, 0x27d4eb2d);
  h ^= h >>> 16;
  return ((h >>> 0) / 0xffffffff) * 2 - 1;
}

export function seededNoise(seed: number, t: number): number {
  const time = Number.isFinite(t) ? t : 0;
  const cell = Math.floor(time);
  const f = time - cell;
  const u = f * f * (3 - 2 * f);
  const a = hash(seed, cell);
  const b = hash(seed, cell + 1);
  return a + (b - a) * u;
}

export function filmProgress(timeMs: number, durationMs: number): number {
  if (!Number.isFinite(timeMs) || !Number.isFinite(durationMs) || durationMs <= 0) return 0;
  const wrapped = ((timeMs % durationMs) + durationMs) % durationMs;
  return wrapped / durationMs;
}

function loopPing(progress: number): number {
  return 0.5 - Math.cos(TAU * progress) / 2;
}

export function cameraAt(move: FilmCameraMove, progress: number, intensity: number): FilmCameraState {
  const p = Number.isFinite(progress) ? progress - Math.floor(progress) : 0;
  const k = 0.4 + 0.85 * clamp01(intensity);
  const ping = loopPing(p);
  const swing = Math.sin(TAU * p);
  const swing2 = Math.sin(TAU * p * 2);
  const angle = TAU * p;

  switch (move) {
    case 'dolly-in':
      return {
        x: swing * 0.16 * k,
        y: 0.08 * swing2 * k,
        z: 6.1 - 2.5 * k * ping,
        lookY: -0.05 * k * ping,
        fov: 46 - 7 * k * ping,
        roll: swing * 0.8 * k,
      };
    case 'dolly-out':
      return {
        x: -swing * 0.16 * k,
        y: 0.08 * swing2 * k,
        z: 3.8 + 2.5 * k * ping,
        lookY: 0.05 * k * ping,
        fov: 39 + 7 * k * ping,
        roll: -swing * 0.8 * k,
      };
    case 'orbit-left':
      return {
        x: -Math.sin(angle) * (1.9 + 1.5 * k),
        y: 0.3 * k * Math.sin(angle),
        z: 3.9 + 1.1 * k + Math.cos(angle) * (1.1 + 0.8 * k),
        lookY: 0.1 * k * Math.cos(angle),
        fov: 43 - 3 * k * ping,
        roll: -1.9 * k * Math.sin(angle),
      };
    case 'orbit-right':
      return {
        x: Math.sin(angle) * (1.9 + 1.5 * k),
        y: 0.3 * k * Math.sin(angle),
        z: 3.9 + 1.1 * k + Math.cos(angle) * (1.1 + 0.8 * k),
        lookY: 0.1 * k * Math.cos(angle),
        fov: 43 - 3 * k * ping,
        roll: 1.9 * k * Math.sin(angle),
      };
    case 'crane-up':
      return {
        x: 0.2 * k * swing,
        y: -1.05 * k + 2.1 * k * ping,
        z: 5.4 - 0.9 * k * ping,
        lookY: 0.35 * k - 0.8 * k * ping,
        fov: 44 - 4 * k * ping,
        roll: 0.7 * k * swing2,
      };
    case 'crane-down':
      return {
        x: -0.2 * k * swing,
        y: 1.05 * k - 2.1 * k * ping,
        z: 5.4 - 0.9 * k * ping,
        lookY: -0.35 * k + 0.8 * k * ping,
        fov: 44 - 4 * k * ping,
        roll: -0.7 * k * swing2,
      };
    case 'push-tilt':
      return {
        x: 0.55 * k * swing,
        y: 0.35 * k * swing2,
        z: 5.9 - 2.1 * k * ping,
        lookY: -0.4 * k * ping,
        fov: 47 - 8 * k * ping,
        roll: 3.1 * k * swing,
      };
    default:
      return {
        x: 0.1 * k * swing,
        y: 0.07 * k * swing2,
        z: 4.9 - 0.22 * k * ping,
        lookY: 0.04 * k * swing,
        fov: 42 - 1.2 * k * ping,
        roll: 0.35 * k * swing,
      };
  }
}

const SPIN_RATE: Readonly<Record<FilmObject, number>> = {
  blob: 1,
  ribbon: 2,
  shards: 1,
  droplets: 1,
  orb: 1,
  cloth: 0,
};

const WOBBLE_GAIN: Readonly<Record<FilmObject, number>> = {
  blob: 1,
  ribbon: 0.7,
  shards: 1.25,
  droplets: 0.85,
  orb: 0.32,
  cloth: 1.4,
};

const BREATHE_GAIN: Readonly<Record<FilmObject, number>> = {
  blob: 0.09,
  ribbon: 0.05,
  shards: 0.12,
  droplets: 0.1,
  orb: 0.04,
  cloth: 0.07,
};

const DRIFT_GAIN: Readonly<Record<FilmObject, number>> = {
  blob: 0.18,
  ribbon: 0.24,
  shards: 0.34,
  droplets: 0.42,
  orb: 0.12,
  cloth: 0.2,
};

const OBJECT_SEED: Readonly<Record<FilmObject, number>> = {
  blob: 11,
  ribbon: 23,
  shards: 37,
  droplets: 53,
  orb: 71,
  cloth: 97,
};

export function objectAt(object: FilmObject, progress: number, intensity: number, turbulence: number): FilmObjectState {
  const p = Number.isFinite(progress) ? progress - Math.floor(progress) : 0;
  const k = 0.4 + 0.85 * clamp01(intensity);
  const turb = clamp01(turbulence);
  const seed = OBJECT_SEED[object] ?? 11;
  const angle = TAU * p;
  const grain = seededNoise(seed, p * 6) * 0.45 + seededNoise(seed + 7, p * 13) * 0.25;

  return {
    spin: angle * SPIN_RATE[object] * (0.6 + 0.8 * k),
    wobble: (Math.sin(angle * 2) * 0.55 + grain) * WOBBLE_GAIN[object] * (0.35 + 1.1 * turb),
    breathe: 1 + BREATHE_GAIN[object] * k * Math.sin(angle) * (0.6 + 0.6 * turb),
    drift: DRIFT_GAIN[object] * k * (Math.sin(angle) * 0.7 + Math.sin(angle * 3) * 0.3),
  };
}

function windows(beat: FilmBeat): { inMs: number; outMs: number } {
  const hold = Math.max(0, beat.holdMs);
  return {
    inMs: Math.min(FILM_BEAT_IN_MS, Math.max(140, hold * 0.45)),
    outMs: Math.min(FILM_BEAT_OUT_MS, Math.max(140, hold * 0.45)),
  };
}

function resolve(beat: FilmBeat, index: number, local: number): FilmBeatSlot | null {
  const { inMs, outMs } = windows(beat);
  const start = beat.atMs;
  const hold = Math.max(0, beat.holdMs);
  const end = start + hold;
  if (local < start || local >= end + outMs) return null;
  if (local < start + inMs) return { beat, index, phase: 'in', t: clamp01((local - start) / inMs) };
  if (local < end) return { beat, index, phase: 'hold', t: clamp01((local - start - inMs) / Math.max(1, hold - inMs)) };
  return { beat, index, phase: 'out', t: clamp01((local - end) / outMs) };
}

export function activeBeats(beats: readonly FilmBeat[], timeMs: number, durationMs: number): FilmBeatSlot[] {
  if (!beats.length) return [];
  const span = durationMs > 0 ? durationMs : 0;
  const local = span > 0 ? filmProgress(timeMs, span) * span : Math.max(0, timeMs);
  const slots: FilmBeatSlot[] = [];
  beats.forEach((beat, index) => {
    const hit = resolve(beat, index, local) ?? (span > 0 ? resolve(beat, index, local + span) : null);
    if (hit) slots.push(hit);
  });
  return slots.sort((a, b) => a.beat.atMs - b.beat.atMs);
}
