import { describe, expect, it } from 'vitest';
import {
  FILM_MAX_CUES,
  FILM_MAX_DURATION_MS,
  FILM_MIN_DURATION_MS,
  FILM_MIN_HOLD_MS,
  TrailerFilmSchema,
  fallbackFilm,
  filmTotalMs,
  sanitizeFilm,
} from './film.schema.js';

function beat(atMs: number, text: string, extra: Record<string, unknown> = {}) {
  return { atMs, holdMs: 2000, kind: 'detail', text, sub: null, accent: false, ...extra };
}

describe('sanitizeFilm com entrada vazia ou malformada', () => {
  it('devolve um filme válido mínimo a partir de um objeto vazio', () => {
    const film = sanitizeFilm({});
    expect(TrailerFilmSchema.safeParse(film).success).toBe(true);
    expect(film.durationMs).toBeGreaterThanOrEqual(FILM_MIN_DURATION_MS);
    expect(film.durationMs).toBeLessThanOrEqual(FILM_MAX_DURATION_MS);
    expect(film.beats.length).toBeGreaterThanOrEqual(3);
    expect(film.beats[0]!.atMs).toBe(0);
  });

  it('nunca lança com entradas absurdas', () => {
    const inputs: unknown[] = [null, undefined, 0, 'filme', [], true, { beats: 'nada', audio: 7, motion: null }, { beats: [null, 3] }];
    for (const input of inputs) {
      const film = sanitizeFilm(input);
      expect(TrailerFilmSchema.safeParse(film).success).toBe(true);
      expect(film.beats.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('ignora valores inválidos de movimento e áudio e usa os padrões', () => {
    const film = sanitizeFilm({ motion: { camera: 'zoom', object: 'fumaca', intensity: 9, turbulence: -4 }, audio: { mood: 'triste', bpm: 400 } });
    expect(film.motion.camera).toBe('dolly-in');
    expect(film.motion.object).toBe('blob');
    expect(film.motion.intensity).toBe(1);
    expect(film.motion.turbulence).toBe(0);
    expect(film.audio.mood).toBe('cinematic');
    expect(film.audio.bpm).toBe(120);
  });
});

describe('sanitizeFilm com beats', () => {
  it('ordena os beats por atMs', () => {
    const film = sanitizeFilm({ durationMs: 9000, beats: [beat(5000, 'fim'), beat(0, 'abre'), beat(2500, 'meio')] });
    expect(film.beats.map((b) => b.text)).toEqual(['abre', 'meio', 'fim']);
    expect(film.beats.map((b) => b.atMs)).toEqual([0, 2500, 5000]);
  });

  it('descarta beats fora da duração', () => {
    const film = sanitizeFilm({ durationMs: 7000, beats: [beat(0, 'abre'), beat(3000, 'meio'), beat(12000, 'fora'), beat(7000, 'limite')] });
    expect(film.beats.map((b) => b.text)).not.toContain('fora');
    expect(film.beats.map((b) => b.text)).not.toContain('limite');
    expect(film.beats.every((b) => b.atMs < film.durationMs)).toBe(true);
  });

  it('limita a seis beats', () => {
    const film = sanitizeFilm({
      durationMs: 10000,
      beats: Array.from({ length: 9 }, (_, index) => beat(index * 500, `beat ${index}`)),
    });
    expect(film.beats).toHaveLength(6);
  });

  it('completa até três beats quando vierem menos', () => {
    const film = sanitizeFilm({ durationMs: 8000, beats: [beat(0, 'único')] });
    expect(film.beats).toHaveLength(3);
    expect(film.beats[0]!.atMs).toBe(0);
    expect(TrailerFilmSchema.safeParse(film).success).toBe(true);
  });

  it('garante o primeiro beat em zero e sem sobreposição absurda', () => {
    const film = sanitizeFilm({
      durationMs: 9000,
      beats: [beat(1200, 'abre', { holdMs: 50 }), beat(1250, 'quase junto', { holdMs: 8000 }), beat(1260, 'colado')],
    });
    expect(film.beats[0]!.atMs).toBe(0);
    film.beats.forEach((current, index) => {
      expect(current.holdMs).toBeGreaterThanOrEqual(FILM_MIN_HOLD_MS);
      const next = film.beats[index + 1];
      if (next) {
        expect(next.atMs).toBeGreaterThan(current.atMs);
        expect(current.atMs + current.holdMs).toBeLessThanOrEqual(next.atMs + 400);
      } else {
        expect(current.atMs + current.holdMs).toBeLessThanOrEqual(film.durationMs);
      }
    });
  });

  it('corta textos longos em 60 e 80 caracteres e normaliza espaços', () => {
    const film = sanitizeFilm({
      durationMs: 9000,
      beats: [beat(0, 'a'.repeat(120), { sub: 'b'.repeat(200) }), beat(3000, '  muitos     espaços  '), beat(6000, 'fecha')],
    });
    expect(film.beats[0]!.text).toHaveLength(60);
    expect(film.beats[0]!.sub).toHaveLength(80);
    expect(film.beats[1]!.text).toBe('muitos espaços');
  });
});

describe('sanitizeFilm com duração', () => {
  it('limita a duração à faixa de 6000 a 10000', () => {
    expect(sanitizeFilm({ durationMs: 200 }).durationMs).toBe(FILM_MIN_DURATION_MS);
    expect(sanitizeFilm({ durationMs: 60_000 }).durationMs).toBe(FILM_MAX_DURATION_MS);
    expect(sanitizeFilm({ durationMs: 8400 }).durationMs).toBe(8400);
  });

  it('respeita o teto informado', () => {
    expect(sanitizeFilm({ durationMs: 10_000 }, 7000).durationMs).toBe(7000);
    expect(sanitizeFilm({ durationMs: 10_000 }, 2000).durationMs).toBe(FILM_MIN_DURATION_MS);
  });
});

describe('sanitizeFilm com cues', () => {
  it('ordena as cues e descarta as que ficam fora da duração', () => {
    const film = sanitizeFilm({
      durationMs: 8000,
      beats: [beat(0, 'abre'), beat(3000, 'meio'), beat(6000, 'fecha')],
      audio: { cues: [{ atMs: 5000, type: 'whoosh', gain: 0.5 }, { atMs: 12_000, type: 'click', gain: 0.5 }, { atMs: 300, type: 'riser', gain: 2 }] },
    });
    expect(film.audio.cues.every((cue) => cue.atMs < 8000)).toBe(true);
    const ats = film.audio.cues.map((cue) => cue.atMs);
    expect(ats).toEqual(ats.slice().sort((a, b) => a - b));
    expect(film.audio.cues.every((cue) => cue.gain >= 0 && cue.gain <= 1)).toBe(true);
  });

  it('limita a doze cues', () => {
    const film = sanitizeFilm({
      durationMs: 9000,
      beats: [beat(0, 'abre'), beat(3000, 'meio'), beat(6000, 'fecha')],
      audio: { cues: Array.from({ length: 20 }, (_, index) => ({ atMs: 700 + index * 300, type: 'click', gain: 0.4 })) },
    });
    expect(film.audio.cues.length).toBeLessThanOrEqual(FILM_MAX_CUES);
    expect(film.audio.cues).toHaveLength(FILM_MAX_CUES);
  });

  it('garante uma cue no início e um fecho com impacto no último terço', () => {
    const film = sanitizeFilm({
      durationMs: 9000,
      beats: [beat(0, 'abre'), beat(3000, 'meio'), beat(6000, 'fecha')],
      audio: { cues: [{ atMs: 2500, type: 'shimmer', gain: 0.5 }] },
    });
    expect(film.audio.cues.some((cue) => cue.atMs <= 600)).toBe(true);
    const closeFrom = 9000 - Math.floor(9000 / 3);
    expect(film.audio.cues.some((cue) => cue.atMs >= closeFrom && (cue.type === 'impact' || cue.type === 'stinger'))).toBe(true);
  });

  it('mantém o fecho que já veio pronto sem duplicar', () => {
    const film = sanitizeFilm({
      durationMs: 9000,
      beats: [beat(0, 'abre'), beat(3000, 'meio'), beat(6000, 'fecha')],
      audio: { cues: [{ atMs: 0, type: 'riser', gain: 0.5 }, { atMs: 8200, type: 'stinger', gain: 0.8 }] },
    });
    expect(film.audio.cues).toHaveLength(2);
  });
});

describe('fallbackFilm', () => {
  it('monta um filme determinístico com os dados do perfil', () => {
    const input = { name: 'Ateliê Doce', handle: '@ateliedoce', niche: 'Confeitaria artesanal', proofText: 'seguidores', proofValue: '12,4 mil', closing: 'Abrir Instagram' };
    const first = fallbackFilm(input);
    const second = fallbackFilm(input);
    expect(first).toEqual(second);
    expect(TrailerFilmSchema.safeParse(first).success).toBe(true);
    expect(first.beats.map((b) => b.text)).toContain('Ateliê Doce');
    expect(first.beats.map((b) => b.text)).toContain('12,4 mil');
    expect(first.beats[first.beats.length - 1]!.kind).toBe('close');
    expect(filmTotalMs(first)).toBe(first.durationMs);
  });

  it('funciona sem nenhum dado', () => {
    const film = fallbackFilm();
    expect(TrailerFilmSchema.safeParse(film).success).toBe(true);
    expect(film.beats.length).toBeGreaterThanOrEqual(3);
  });
});
