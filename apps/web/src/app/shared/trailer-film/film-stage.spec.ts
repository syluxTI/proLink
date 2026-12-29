import { FILM_CAMERA_MOVES, FILM_OBJECTS, type FilmBeat } from '../../core/api/film.types';
import { activeBeats, cameraAt, easeInOutSine, easeOutExpo, filmProgress, objectAt, seededNoise } from './film-stage';

function beat(atMs: number, holdMs: number, text: string): FilmBeat {
  return { atMs, holdMs, kind: 'offer', text, sub: null, accent: false };
}

describe('emenda do loop da camera', () => {
  it('o fim do filme encosta no comeco em todos os movimentos', () => {
    for (const move of FILM_CAMERA_MOVES) {
      for (const intensity of [0, 0.5, 1]) {
        const end = cameraAt(move, 0.999, intensity);
        const start = cameraAt(move, 0, intensity);
        expect(Math.abs(end.x - start.x)).toBeLessThan(0.06);
        expect(Math.abs(end.y - start.y)).toBeLessThan(0.06);
        expect(Math.abs(end.z - start.z)).toBeLessThan(0.06);
        expect(Math.abs(end.lookY - start.lookY)).toBeLessThan(0.06);
        expect(Math.abs(end.fov - start.fov)).toBeLessThan(0.06);
        expect(Math.abs(end.roll - start.roll)).toBeLessThan(0.06);
      }
    }
  });

  it('a trajetoria se mantem dentro de faixas filmaveis', () => {
    for (const move of FILM_CAMERA_MOVES) {
      for (let step = 0; step <= 60; step++) {
        const shot = cameraAt(move, step / 60, 1);
        expect(shot.z).toBeGreaterThan(1.4);
        expect(shot.z).toBeLessThan(10);
        expect(shot.fov).toBeGreaterThan(28);
        expect(shot.fov).toBeLessThan(60);
        expect(Math.abs(shot.x)).toBeLessThan(6);
        expect(Math.abs(shot.y)).toBeLessThan(4);
        expect(Math.abs(shot.roll)).toBeLessThan(12);
        expect(Number.isFinite(shot.lookY)).toBe(true);
      }
    }
  });

  it('o progresso normaliza e da a volta', () => {
    expect(filmProgress(0, 8000)).toBe(0);
    expect(filmProgress(4000, 8000)).toBeCloseTo(0.5, 6);
    expect(filmProgress(8000, 8000)).toBe(0);
    expect(filmProgress(9000, 8000)).toBeCloseTo(0.125, 6);
    expect(filmProgress(-1000, 8000)).toBeCloseTo(0.875, 6);
    expect(filmProgress(500, 0)).toBe(0);
  });
});

describe('comportamento dos objetos', () => {
  it('cada variante responde a intensidade e turbulencia sem estourar', () => {
    for (const object of FILM_OBJECTS) {
      for (let step = 0; step <= 40; step++) {
        const state = objectAt(object, step / 40, 1, 1);
        expect(Number.isFinite(state.spin)).toBe(true);
        expect(Math.abs(state.wobble)).toBeLessThan(4);
        expect(state.breathe).toBeGreaterThan(0.6);
        expect(state.breathe).toBeLessThan(1.4);
        expect(Math.abs(state.drift)).toBeLessThan(2);
      }
      const calm = objectAt(object, 0.3, 0, 0);
      const wild = objectAt(object, 0.3, 1, 1);
      expect(Math.abs(wild.drift)).toBeGreaterThanOrEqual(Math.abs(calm.drift));
    }
  });
});

describe('ruido com semente', () => {
  it('a mesma semente devolve sempre o mesmo valor', () => {
    for (let step = 0; step < 20; step++) {
      const t = step * 0.37;
      expect(seededNoise(42, t)).toBe(seededNoise(42, t));
    }
  });

  it('sementes diferentes andam por caminhos diferentes', () => {
    expect(seededNoise(1, 3.5)).not.toBe(seededNoise(2, 3.5));
  });

  it('fica na faixa de menos um a um', () => {
    for (let step = 0; step < 200; step++) {
      const value = seededNoise(7, step * 0.13);
      expect(value).toBeGreaterThanOrEqual(-1);
      expect(value).toBeLessThanOrEqual(1);
    }
  });

  it('as curvas de aceleracao batem nos extremos', () => {
    expect(easeInOutSine(0)).toBeCloseTo(0, 6);
    expect(easeInOutSine(1)).toBeCloseTo(1, 6);
    expect(easeInOutSine(0.5)).toBeCloseTo(0.5, 6);
    expect(easeOutExpo(0)).toBeCloseTo(0, 6);
    expect(easeOutExpo(1)).toBe(1);
  });
});

describe('resolucao dos textos do filme', () => {
  const beats = [beat(0, 2000, 'abre'), beat(2000, 2000, 'nome'), beat(4000, 2000, 'oferta')];

  it('o primeiro texto entra, permanece e sai', () => {
    const entering = activeBeats(beats, 100, 10000);
    expect(entering[0]!.beat.text).toBe('abre');
    expect(entering[0]!.phase).toBe('in');

    const holding = activeBeats(beats, 1200, 10000);
    expect(holding.find((slot) => slot.beat.text === 'abre')!.phase).toBe('hold');

    const leaving = activeBeats(beats, 2100, 10000);
    expect(leaving.find((slot) => slot.beat.text === 'abre')!.phase).toBe('out');
  });

  it('textos vizinhos se cruzam na troca', () => {
    const slots = activeBeats(beats, 2150, 10000);
    expect(slots).toHaveLength(2);
    expect(slots[0]!.beat.text).toBe('abre');
    expect(slots[0]!.phase).toBe('out');
    expect(slots[1]!.beat.text).toBe('nome');
    expect(slots[1]!.phase).toBe('in');
    expect(slots[0]!.t).toBeGreaterThan(0);
    expect(slots[0]!.t).toBeLessThan(1);
  });

  it('o avanco dentro da fase vai de zero a um', () => {
    const early = activeBeats(beats, 10, 10000)[0]!;
    const late = activeBeats(beats, 400, 10000)[0]!;
    expect(early.t).toBeLessThan(late.t);
    expect(early.t).toBeGreaterThanOrEqual(0);
    expect(late.t).toBeLessThanOrEqual(1);
  });

  it('nada fica na tela fora da janela do beat', () => {
    expect(activeBeats(beats, 7000, 10000)).toHaveLength(0);
    expect(activeBeats([], 1000, 10000)).toHaveLength(0);
  });

  it('o rabo do ultimo texto reaparece depois da virada do loop', () => {
    const last = [beat(0, 1000, 'abre'), beat(7800, 2200, 'fecha')];
    const slots = activeBeats(last, 100, 10000);
    expect(slots.some((slot) => slot.beat.text === 'fecha' && slot.phase === 'out')).toBe(true);
  });
});
