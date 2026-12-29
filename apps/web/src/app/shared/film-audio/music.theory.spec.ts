import { FILM_AUDIO_MOODS, type FilmScale } from '../../core/api/film.types';
import { barMs, beatMs, chordProgression, degreeToSemitone, frequency, noteToSemitone, scaleSemitones, voicing } from './music.theory';

describe('frequencias e graus da teoria musical do filme', () => {
  it('a nota la da quarta oitava soa em 440 Hz', () => {
    expect(frequency(noteToSemitone('A'), 4)).toBeCloseTo(440, 6);
  });

  it('o do da quarta oitava soa perto de 261,63 Hz', () => {
    expect(frequency(noteToSemitone('C'), 4)).toBeCloseTo(261.63, 2);
  });

  it('uma oitava acima dobra a frequencia', () => {
    expect(frequency(noteToSemitone('A'), 5)).toBeCloseTo(880, 6);
  });

  it('cada nota tem o semitom esperado', () => {
    expect(noteToSemitone('C')).toBe(0);
    expect(noteToSemitone('F#')).toBe(6);
    expect(noteToSemitone('B')).toBe(11);
  });

  it('os graus de cada modo seguem a escala certa', () => {
    expect(scaleSemitones('major')).toEqual([0, 2, 4, 5, 7, 9, 11]);
    expect(scaleSemitones('minor')).toEqual([0, 2, 3, 5, 7, 8, 10]);
    expect(scaleSemitones('dorian')).toEqual([0, 2, 3, 5, 7, 9, 10]);
    expect(scaleSemitones('lydian')).toEqual([0, 2, 4, 6, 7, 9, 11]);
    expect(scaleSemitones('mixolydian')).toEqual([0, 2, 4, 5, 7, 9, 10]);
  });

  it('alterar a lista devolvida nao contamina a proxima chamada', () => {
    const first = scaleSemitones('major');
    first[0] = 99;
    expect(scaleSemitones('major')[0]).toBe(0);
  });

  it('o grau acima da escala sobe uma oitava', () => {
    expect(degreeToSemitone(7, 'C', 'major')).toBe(12);
    expect(degreeToSemitone(8, 'C', 'major')).toBe(14);
  });
});

describe('progressoes por clima', () => {
  it('todo clima entrega de dois a quatro acordes com ao menos tres notas', () => {
    for (const mood of FILM_AUDIO_MOODS) {
      const chords = chordProgression(mood, 'major');
      expect(chords.length).toBeGreaterThanOrEqual(2);
      expect(chords.length).toBeLessThanOrEqual(4);
      for (const chord of chords) expect(chord.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('o clima minimal fica em dois acordes e o driving em quatro', () => {
    expect(chordProgression('minimal', 'minor')).toHaveLength(2);
    expect(chordProgression('driving', 'minor')).toHaveLength(4);
  });

  it('warm comeca na tonica e vai para a subdominante', () => {
    const chords = chordProgression('warm', 'major');
    expect(chords[0]).toEqual([0, 2, 4]);
    expect(chords[1]).toEqual([3, 5, 7]);
  });

  it('airy usa acordes com nona', () => {
    for (const chord of chordProgression('airy', 'lydian')) expect(chord).toHaveLength(4);
  });

  it('luxe e cinematic abrem o acorde com suspensao', () => {
    expect(chordProgression('luxe', 'major')[0]).toContain(3);
    expect(chordProgression('cinematic', 'major')[0]).toContain(4);
  });

  it('a progressao e deterministica', () => {
    const scales: FilmScale[] = ['major', 'minor', 'dorian', 'lydian', 'mixolydian'];
    for (const mood of FILM_AUDIO_MOODS) {
      for (const scale of scales) expect(chordProgression(mood, scale)).toEqual(chordProgression(mood, scale));
    }
  });
});

describe('vozes e tempo', () => {
  it('a voz do acorde devolve uma frequencia por grau comecando na fundamental', () => {
    const notes = voicing([0, 2, 4], 'A', 'minor', 4);
    expect(notes).toHaveLength(3);
    expect(notes[0]).toBeCloseTo(440, 6);
    expect(notes[1]).toBeGreaterThan(notes[0]);
    expect(notes[2]).toBeGreaterThan(notes[1]);
  });

  it('o compasso tem quatro tempos', () => {
    expect(beatMs(120)).toBeCloseTo(500, 6);
    expect(barMs(120)).toBeCloseTo(2000, 6);
    expect(barMs(90)).toBeCloseTo(beatMs(90) * 4, 6);
  });

  it('bpm invalido cai no padrao de 90', () => {
    expect(beatMs(0)).toBeCloseTo(60000 / 90, 6);
    expect(beatMs(Number.NaN)).toBeCloseTo(60000 / 90, 6);
  });

  it('bpm fora da faixa e limitado', () => {
    expect(beatMs(5)).toBeCloseTo(60000 / 40, 6);
    expect(beatMs(900)).toBeCloseTo(60000 / 220, 6);
  });
});
