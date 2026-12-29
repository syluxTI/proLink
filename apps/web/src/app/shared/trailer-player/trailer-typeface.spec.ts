import { TRAILER_TYPEFACE_FALLBACK, resolveTrailerTypeface, type TrailerMood, type TrailerScript, type TrailerTypeface } from '../../core/api/trailer.types';

function script(mood: TrailerMood, typeface?: unknown): Pick<TrailerScript, 'mood' | 'typeface'> {
  return { mood, typeface: typeface as TrailerTypeface | null | undefined };
}

const MOODS: TrailerMood[] = ['bold', 'calm', 'playful', 'elegant', 'tech', 'warm', 'hype'];

describe('resolucao da fonte do trailer', () => {
  it('usa o typeface enviado pelo backend quando ele e valido', () => {
    expect(resolveTrailerTypeface(script('calm', 'luxury'))).toBe('luxury');
    expect(resolveTrailerTypeface(script('hype', 'handwritten'))).toBe('handwritten');
    expect(resolveTrailerTypeface(script('tech', 'editorial'))).toBe('editorial');
  });

  it('cai no fallback do mood quando o script antigo nao tem typeface', () => {
    for (const mood of MOODS) {
      expect(resolveTrailerTypeface(script(mood))).toBe(TRAILER_TYPEFACE_FALLBACK[mood]);
      expect(resolveTrailerTypeface(script(mood, null))).toBe(TRAILER_TYPEFACE_FALLBACK[mood]);
    }
  });

  it('cai no fallback do mood quando o valor e invalido', () => {
    for (const mood of MOODS) {
      expect(resolveTrailerTypeface(script(mood, 'comic'))).toBe(TRAILER_TYPEFACE_FALLBACK[mood]);
      expect(resolveTrailerTypeface(script(mood, ''))).toBe(TRAILER_TYPEFACE_FALLBACK[mood]);
      expect(resolveTrailerTypeface(script(mood, 42))).toBe(TRAILER_TYPEFACE_FALLBACK[mood]);
    }
  });

  it('mapeia cada mood para a familia combinada com o conteudo', () => {
    expect(TRAILER_TYPEFACE_FALLBACK).toEqual({
      hype: 'condensed',
      bold: 'geometric',
      tech: 'mono',
      elegant: 'serif',
      calm: 'grotesk',
      warm: 'rounded',
      playful: 'rounded',
    });
  });
});
