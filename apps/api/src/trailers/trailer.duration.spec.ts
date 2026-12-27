import { describe, expect, it } from 'vitest';
import type { AppEnv } from '../config/env.js';
import {
  DEFAULT_MIN_SCENE_MS,
  HYPE_MIN_SCENE_MS,
  STANDARD_MIN_SCENE_MS,
  TRAILER_DURATION_TARGETS,
  TRAILER_TARGET_MS,
  minSceneMsForScript,
  normalizeStoredTrailer,
  normalizeTrailerDuration,
  sanitizeTrailer,
  trailerDurationTargetFor,
  trailerTotalMs,
  type TrailerDurationTarget,
  type TrailerScene,
  type TrailerScript,
} from './trailer.schema.js';
import { auditStoredScript } from './backfill-durations.js';
import { MIN_SCENE_MS_BY_MODE, TrailerService, type TrailerContext } from './trailer.service.js';

const PALETTE = ['#101010', '#D62976'];

function scene(text: string, durationMs: number, kind: TrailerScene['kind'] = 'statement'): TrailerScene {
  return { kind, text, sub: null, items: null, value: null, emoji: null, media: null, mediaFit: null, durationMs };
}

function script(scenes: TrailerScene[], mood: TrailerScript['mood'] = 'elegant'): TrailerScript {
  return { mood, palette: PALETTE, headline: 'Luis', tagline: 'Instagram de Luis', scenes, hashtags: [] };
}

function standardLimits(target: TrailerDurationTarget) {
  return { target, minSceneMs: MIN_SCENE_MS_BY_MODE.standard };
}

function hypeLimits(target: TrailerDurationTarget) {
  return { maxScenes: 12, minDuration: 600, target, minSceneMs: MIN_SCENE_MS_BY_MODE.hype };
}

function makeService(): TrailerService {
  return new TrailerService({ claudeModel: 'claude-test', anthropicApiKey: undefined } as unknown as AppEnv);
}

function context(mode: TrailerContext['mode'], durationTarget?: TrailerDurationTarget): TrailerContext {
  return {
    displayName: 'Luis Henrique',
    headline: 'Designer de produto',
    bio: 'Desenho interfaces e escrevo sobre o processo todo dia.',
    accentColor: '#0066ff',
    tasteNotes: null,
    platform: 'INSTAGRAM',
    label: 'Ver no Instagram',
    handle: 'luis.h',
    url: 'https://instagram.com/luis.h',
    preview: null,
    pageText: null,
    notes: 'bastidores, estudos de caso, dicas rápidas, processo',
    mode,
    durationTarget,
  };
}

describe('normalizeTrailerDuration', () => {
  it('fecha a soma exata nos três alvos', () => {
    const base = script([scene('Luis', 2800, 'title'), scene('No Instagram', 2400), scene('Bastidores', 3400), scene('Abrir', 2400, 'cta')]);
    for (const target of TRAILER_DURATION_TARGETS) {
      const normalized = normalizeTrailerDuration(base, { target, minSceneMs: 500 });
      expect(trailerTotalMs(normalized)).toBe(TRAILER_TARGET_MS[target]);
      expect(normalized.scenes.every((s) => Number.isInteger(s.durationMs))).toBe(true);
    }
  });

  it('mantém a proporção original entre as cenas', () => {
    const base = script([scene('a', 1000, 'title'), scene('b', 2000), scene('c', 3000, 'cta')]);
    const normalized = normalizeTrailerDuration(base, { target: 'nonskippable', minSceneMs: 500 });
    expect(normalized.scenes.map((s) => s.durationMs)).toEqual([2500, 5000, 7500]);
  });

  it('distribui o resto do arredondamento sem perder milissegundos', () => {
    const base = script([scene('a', 1, 'title'), scene('b', 1), scene('c', 1), scene('d', 1), scene('e', 1), scene('f', 1), scene('g', 1, 'cta')]);
    const normalized = normalizeTrailerDuration(base, { target: 'nonskippable', minSceneMs: 500 });
    expect(trailerTotalMs(normalized)).toBe(15000);
    expect(normalized.scenes.map((s) => s.durationMs)).toEqual([2143, 2143, 2143, 2143, 2143, 2143, 2142]);
  });

  it('respeita o piso por cena elevando as cenas curtas e tirando o tempo das longas', () => {
    const base = script([scene('a', 100, 'title'), scene('b', 100), scene('c', 20000, 'cta')]);
    const normalized = normalizeTrailerDuration(base, { target: 'bumper', minSceneMs: 500 });
    expect(normalized.scenes.map((s) => s.durationMs)).toEqual([500, 500, 5000]);
    expect(trailerTotalMs(normalized)).toBe(6000);
  });

  it('acomoda muitas cenas num alvo curto', () => {
    const many = Array.from({ length: 12 }, (_, i) => scene(`c${i}`, 700 + i * 50, i === 0 ? 'title' : i === 11 ? 'cta' : 'statement'));
    const normalized = normalizeTrailerDuration(script(many, 'hype'), { target: 'bumper', minSceneMs: 500 });
    expect(normalized.scenes).toHaveLength(12);
    expect(normalized.scenes.map((s) => s.durationMs)).toEqual(Array.from({ length: 12 }, () => 500));
    expect(trailerTotalMs(normalized)).toBe(6000);
  });

  it('reduz cenas de forma determinística quando o alvo não cabe no piso', () => {
    const base = script([
      scene('abre', 1000, 'title'),
      scene('curta', 600),
      scene('forte', 3000),
      scene('media', 700),
      scene('prova', 2000, 'stat'),
      scene('resto', 800),
      scene('fecha', 1200, 'cta'),
    ]);
    const normalized = normalizeTrailerDuration(base, { target: 'bumper', minSceneMs: 1200 });
    expect(normalized.scenes.map((s) => s.text)).toEqual(['abre', 'forte', 'prova', 'resto', 'fecha']);
    expect(normalized.scenes.map((s) => s.durationMs)).toEqual([1200, 1200, 1200, 1200, 1200]);
    expect(trailerTotalMs(normalized)).toBe(6000);
  });

  it('encurta as cenas em vez de descartar quando o piso pedido não cabe', () => {
    const base = script([scene('abre', 900, 'title'), scene('meio', 5000), scene('outro', 4000), scene('fecha', 900, 'cta')]);
    const normalized = normalizeTrailerDuration(base, { target: 'bumper', minSceneMs: 3000 });
    expect(normalized.scenes.map((s) => s.text)).toEqual(['abre', 'meio', 'outro', 'fecha']);
    expect(normalized.scenes.map((s) => s.durationMs)).toEqual([1500, 1500, 1500, 1500]);
    expect(trailerTotalMs(normalized)).toBe(6000);
  });

  it('lida com poucas cenas e com durações ausentes', () => {
    const single = normalizeTrailerDuration(script([scene('só', 900, 'title')]), { target: 'ctv' });
    expect(single.scenes.map((s) => s.durationMs)).toEqual([30000]);
    const zeroed = normalizeTrailerDuration(script([scene('a', 0, 'title'), scene('b', 0), scene('c', 0, 'cta')]), { target: 'nonskippable' });
    expect(zeroed.scenes.map((s) => s.durationMs)).toEqual([5000, 5000, 5000]);
    expect(normalizeTrailerDuration(script([]), { target: 'bumper' }).scenes).toEqual([]);
  });

  it('usa nonskippable como alvo padrão', () => {
    const base = script([scene('a', 2800, 'title'), scene('b', 2400), scene('c', 2400, 'cta')]);
    expect(trailerTotalMs(normalizeTrailerDuration(base))).toBe(15000);
    expect(DEFAULT_MIN_SCENE_MS).toBe(500);
  });
});

describe('sanitizeTrailer', () => {
  it('normaliza o modo standard em todos os alvos', () => {
    const base = script([
      scene('Luis Henrique', 2800, 'title'),
      scene('Luis no Instagram', 2400),
      scene('Bastidores e processo', 3400, 'list'),
      scene('Abrir Instagram', 2400, 'cta'),
    ]);
    for (const target of TRAILER_DURATION_TARGETS) {
      const result = sanitizeTrailer(base, PALETTE, standardLimits(target));
      expect(trailerTotalMs(result)).toBe(TRAILER_TARGET_MS[target]);
      expect(Math.min(...result.scenes.map((s) => s.durationMs))).toBeGreaterThanOrEqual(MIN_SCENE_MS_BY_MODE.standard);
    }
  });

  it('normaliza o modo hype em todos os alvos', () => {
    const many = Array.from({ length: 14 }, (_, i) => scene(`cena ${i}`, 700 + i * 60, i === 0 ? 'title' : 'statement'));
    for (const target of TRAILER_DURATION_TARGETS) {
      const result = sanitizeTrailer(script(many, 'hype'), PALETTE, hypeLimits(target));
      expect(result.scenes.length).toBeLessThanOrEqual(12);
      expect(trailerTotalMs(result)).toBe(TRAILER_TARGET_MS[target]);
      expect(Math.min(...result.scenes.map((s) => s.durationMs))).toBeGreaterThanOrEqual(MIN_SCENE_MS_BY_MODE.hype);
    }
  });

  it('corta cenas do standard quando sete cenas não cabem no bumper', () => {
    const seven = Array.from({ length: 7 }, (_, i) => scene(`cena ${i}`, 2000 + i * 300, i === 0 ? 'title' : i === 6 ? 'cta' : 'statement'));
    const result = sanitizeTrailer(script(seven), PALETTE, standardLimits('bumper'));
    expect(result.scenes).toHaveLength(5);
    expect(result.scenes.map((s) => s.durationMs)).toEqual([1200, 1200, 1200, 1200, 1200]);
    expect(result.scenes[0]!.text).toBe('cena 0');
    expect(result.scenes.at(-1)!.text).toBe('cena 6');
  });

  it('completa roteiros com menos de quatro cenas e ainda fecha o alvo', () => {
    const result = sanitizeTrailer(script([scene('Luis', 2800, 'title')]), PALETTE, standardLimits('nonskippable'));
    expect(result.scenes).toHaveLength(4);
    expect(trailerTotalMs(result)).toBe(15000);
  });
});

describe('TrailerService local fallback', () => {
  it('entrega o alvo exato no modo standard', async () => {
    const service = makeService();
    for (const target of TRAILER_DURATION_TARGETS) {
      const result = await service.generate(context('standard', target));
      expect(result.source).toBe('local');
      expect(trailerTotalMs(result.script)).toBe(TRAILER_TARGET_MS[target]);
      expect(Math.min(...result.script.scenes.map((s) => s.durationMs))).toBeGreaterThanOrEqual(MIN_SCENE_MS_BY_MODE.standard);
    }
  });

  it('entrega o alvo exato no modo hype', async () => {
    const service = makeService();
    for (const target of TRAILER_DURATION_TARGETS) {
      const result = await service.generate(context('hype', target));
      expect(result.source).toBe('local');
      expect(trailerTotalMs(result.script)).toBe(TRAILER_TARGET_MS[target]);
      expect(Math.min(...result.script.scenes.map((s) => s.durationMs))).toBeGreaterThanOrEqual(MIN_SCENE_MS_BY_MODE.hype);
    }
  });

  it('usa nonskippable quando o alvo não é informado', async () => {
    const service = makeService();
    const result = await service.generate(context('standard'));
    expect(trailerTotalMs(result.script)).toBe(15000);
  });
});

describe('normalizeStoredTrailer', () => {
  it('nao mexe num roteiro standard que ja fecha o alvo', () => {
    const normalized = normalizeTrailerDuration(
      script([scene('Luis', 2800, 'title'), scene('No Instagram', 2400), scene('Bastidores', 3400), scene('Abrir', 2400, 'cta')]),
      { target: 'nonskippable', minSceneMs: STANDARD_MIN_SCENE_MS },
    );
    expect(normalizeStoredTrailer(normalized)).toEqual(normalized);
    expect(trailerTotalMs(normalizeStoredTrailer(normalized))).toBe(15000);
  });

  it('nao mexe num roteiro hype que ja fecha o alvo', () => {
    const many = Array.from({ length: 12 }, (_, i) => scene(`cena ${i}`, 700 + i * 60, i === 0 ? 'title' : i === 11 ? 'cta' : 'statement'));
    const normalized = normalizeTrailerDuration(script(many, 'hype'), { target: 'nonskippable', minSceneMs: HYPE_MIN_SCENE_MS });
    expect(normalizeStoredTrailer(normalized)).toEqual(normalized);
  });

  it('e idempotente em todos os alvos e nos dois moods', () => {
    const scenes = [scene('a', 900, 'title'), scene('b', 3100), scene('c', 1700, 'stat'), scene('d', 1950, 'cta')];
    for (const target of TRAILER_DURATION_TARGETS) {
      for (const mood of ['elegant', 'hype'] as const) {
        const base = script(scenes, mood);
        const once = normalizeTrailerDuration(base, { target, minSceneMs: minSceneMsForScript(base) });
        expect(trailerTotalMs(once)).toBe(TRAILER_TARGET_MS[target]);
        expect(normalizeStoredTrailer(once)).toEqual(once);
      }
    }
  });

  it('puxa o roteiro legado de 7650ms para o alvo exato sem perder cenas', () => {
    const legacy = script(
      [
        scene('Luis', 1100, 'title'),
        scene('no Instagram', 800),
        scene('Conteudo direto.', 900),
        scene('Voce encontra', 1300, 'list'),
        scene('novidades', 900, 'stat'),
        scene('Desenho interfaces todo dia.', 1200, 'quote'),
        scene('Sem enrolacao.', 750),
        scene('Abrir Instagram', 700, 'cta'),
      ],
      'hype',
    );
    expect(trailerTotalMs(legacy)).toBe(7650);
    expect(trailerDurationTargetFor(legacy)).toBe('nonskippable');

    const normalized = normalizeStoredTrailer(legacy);
    expect(trailerTotalMs(normalized)).toBe(TRAILER_TARGET_MS.nonskippable);
    expect(normalized.scenes).toHaveLength(8);
    expect(Math.min(...normalized.scenes.map((s) => s.durationMs))).toBeGreaterThanOrEqual(HYPE_MIN_SCENE_MS);
    expect(normalized.scenes.every((s) => Number.isInteger(s.durationMs))).toBe(true);
    expect(normalizeStoredTrailer(normalized)).toEqual(normalized);
  });

  it('preserva o bucket de quem ja esta em bumper ou ctv', () => {
    const bumper = normalizeTrailerDuration(script([scene('a', 1000, 'title'), scene('b', 2000), scene('c', 1500, 'cta')]), {
      target: 'bumper',
      minSceneMs: STANDARD_MIN_SCENE_MS,
    });
    expect(trailerDurationTargetFor(bumper)).toBe('bumper');
    expect(trailerTotalMs(normalizeStoredTrailer(bumper))).toBe(6000);

    const ctv = normalizeTrailerDuration(script([scene('a', 1000, 'title'), scene('b', 2000), scene('c', 1500, 'cta')]), {
      target: 'ctv',
      minSceneMs: STANDARD_MIN_SCENE_MS,
    });
    expect(trailerDurationTargetFor(ctv)).toBe('ctv');
    expect(trailerTotalMs(normalizeStoredTrailer(ctv))).toBe(30000);
  });

  it('eleva cenas abaixo do piso mesmo quando a soma ja bate o alvo', () => {
    const sneaky = script([scene('a', 300, 'title'), scene('b', 14400), scene('c', 300, 'cta')]);
    expect(trailerTotalMs(sneaky)).toBe(15000);
    const normalized = normalizeStoredTrailer(sneaky);
    expect(normalized.scenes.map((s) => s.durationMs)).toEqual([1200, 12600, 1200]);
    expect(trailerTotalMs(normalized)).toBe(15000);
  });

  it('escolhe o piso pelo mood gravado', () => {
    expect(minSceneMsForScript(script([scene('a', 1000, 'title')], 'hype'))).toBe(HYPE_MIN_SCENE_MS);
    expect(minSceneMsForScript(script([scene('a', 1000, 'title')], 'elegant'))).toBe(STANDARD_MIN_SCENE_MS);
  });
});

describe('auditStoredScript', () => {
  it('marca o roteiro legado como fora do alvo', () => {
    const legacy = script([scene('a', 1100, 'title'), scene('b', 3400), scene('c', 3150, 'cta')], 'hype');
    const audit = auditStoredScript('link-1', legacy);
    expect(audit).toMatchObject({ linkId: 'link-1', totalMsBefore: 7650, totalMsAfter: 15000, changed: true, target: 'nonskippable' });
  });

  it('nao marca o roteiro ja normalizado', () => {
    const ok = normalizeTrailerDuration(script([scene('a', 1100, 'title'), scene('b', 3400), scene('c', 3150, 'cta')], 'hype'), {
      target: 'nonskippable',
      minSceneMs: HYPE_MIN_SCENE_MS,
    });
    expect(auditStoredScript('link-1', ok)?.changed).toBe(false);
  });

  it('devolve null para roteiro que nao bate o schema', () => {
    expect(auditStoredScript('link-1', { mood: 'bold' })).toBeNull();
  });
});
