export type FilmCameraMove = 'dolly-in' | 'dolly-out' | 'orbit-left' | 'orbit-right' | 'crane-up' | 'crane-down' | 'push-tilt' | 'hold';
export type FilmObject = 'blob' | 'ribbon' | 'shards' | 'droplets' | 'orb' | 'cloth';
export type FilmBeatKind = 'open' | 'name' | 'offer' | 'proof' | 'detail' | 'close';
export type FilmAudioMood = 'warm' | 'airy' | 'driving' | 'minimal' | 'luxe' | 'cinematic';
export type FilmCueType = 'whoosh' | 'impact' | 'shimmer' | 'riser' | 'click' | 'sub-drop' | 'stinger';
export type FilmNote = 'C' | 'C#' | 'D' | 'D#' | 'E' | 'F' | 'F#' | 'G' | 'G#' | 'A' | 'A#' | 'B';
export type FilmScale = 'major' | 'minor' | 'dorian' | 'lydian' | 'mixolydian';

export const FILM_CAMERA_MOVES: readonly FilmCameraMove[] = [
  'dolly-in',
  'dolly-out',
  'orbit-left',
  'orbit-right',
  'crane-up',
  'crane-down',
  'push-tilt',
  'hold',
];

export const FILM_OBJECTS: readonly FilmObject[] = ['blob', 'ribbon', 'shards', 'droplets', 'orb', 'cloth'];

export const FILM_BEAT_KINDS: readonly FilmBeatKind[] = ['open', 'name', 'offer', 'proof', 'detail', 'close'];

export const FILM_AUDIO_MOODS: readonly FilmAudioMood[] = ['warm', 'airy', 'driving', 'minimal', 'luxe', 'cinematic'];

export const FILM_CUE_TYPES: readonly FilmCueType[] = ['whoosh', 'impact', 'shimmer', 'riser', 'click', 'sub-drop', 'stinger'];

export const FILM_MIN_DURATION_MS = 6000;
export const FILM_MAX_DURATION_MS = 10000;

export interface FilmBeat {
  atMs: number;
  holdMs: number;
  kind: FilmBeatKind;
  text: string;
  sub: string | null;
  accent: boolean;
}

export interface FilmMotion {
  camera: FilmCameraMove;
  object: FilmObject;
  intensity: number;
  turbulence: number;
}

export interface FilmAudioCue {
  atMs: number;
  type: FilmCueType;
  gain: number;
}

export interface FilmAudioPlan {
  mood: FilmAudioMood;
  bpm: number;
  key: FilmNote;
  scale: FilmScale;
  cues: FilmAudioCue[];
}

export interface TrailerFilm {
  durationMs: number;
  beats: FilmBeat[];
  motion: FilmMotion;
  audio: FilmAudioPlan;
}
