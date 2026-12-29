import type { FilmAudioMood, FilmNote, FilmScale } from '../../core/api/film.types';

const NOTES: readonly FilmNote[] = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const SCALES: Readonly<Record<FilmScale, readonly number[]>> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
};

const PROGRESSIONS: Readonly<Record<FilmAudioMood, readonly (readonly number[])[]>> = {
  warm: [
    [0, 2, 4],
    [3, 5, 7],
    [0, 2, 4, 8],
  ],
  airy: [
    [0, 2, 4, 8],
    [3, 5, 7, 11],
    [4, 6, 8, 12],
  ],
  driving: [
    [0, 2, 4],
    [5, 7, 9],
    [3, 5, 7],
    [4, 6, 8],
  ],
  minimal: [
    [0, 2, 4],
    [5, 7, 9],
  ],
  luxe: [
    [0, 3, 4, 6],
    [5, 8, 9, 11],
    [3, 6, 7, 9],
    [0, 3, 4, 8],
  ],
  cinematic: [
    [0, 4, 6, 9],
    [3, 7, 9, 12],
    [5, 9, 11, 14],
    [0, 4, 6, 11],
  ],
};

const MIN_BPM = 40;
const MAX_BPM = 220;
const DEFAULT_BPM = 90;

export function noteToSemitone(note: FilmNote): number {
  const index = NOTES.indexOf(note);
  return index < 0 ? 0 : index;
}

export function frequency(semitone: number, octave: number): number {
  const midi = (octave + 1) * 12 + semitone;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function scaleSemitones(scale: FilmScale): number[] {
  return [...(SCALES[scale] ?? SCALES.major)];
}

export function chordProgression(mood: FilmAudioMood, scale: FilmScale): number[][] {
  const base = PROGRESSIONS[mood] ?? PROGRESSIONS.warm;
  const bright = scale === 'lydian' || scale === 'major' || scale === 'mixolydian';
  return base.map((chord, index) => {
    const degrees = [...chord];
    if (!bright && (mood === 'luxe' || mood === 'cinematic') && index === base.length - 1) degrees.push(degrees[0] + 7);
    return degrees;
  });
}

export function degreeToSemitone(degree: number, key: FilmNote, scale: FilmScale): number {
  const steps = scaleSemitones(scale);
  const span = steps.length;
  const octaveShift = Math.floor(degree / span);
  const index = ((degree % span) + span) % span;
  return noteToSemitone(key) + steps[index] + 12 * octaveShift;
}

export function voicing(chord: readonly number[], key: FilmNote, scale: FilmScale, octave: number): number[] {
  return chord.map((degree) => frequency(degreeToSemitone(degree, key, scale), octave));
}

export function beatMs(bpm: number): number {
  const safe = Number.isFinite(bpm) && bpm > 0 ? Math.min(MAX_BPM, Math.max(MIN_BPM, bpm)) : DEFAULT_BPM;
  return 60000 / safe;
}

export function barMs(bpm: number): number {
  return beatMs(bpm) * 4;
}
