import { describe, expect, it } from 'vitest';
import type { AppEnv } from '../config/env.js';
import { emptySocialProfile, formatCount, type SocialProfileData } from '../social/social-profile.types.js';
import {
  FILM_MAX_DURATION_MS,
  FILM_MIN_DURATION_MS,
  TrailerFilmSchema,
  fallbackFilm,
} from './film.schema.js';
import {
  DEFAULT_FILM_DIRECTION,
  TrailerService,
  filmDirectionFor,
  scenesFromFilm,
  type FilmNicheContext,
  type TrailerContext,
} from './trailer.service.js';

function profile(overrides: Partial<SocialProfileData> = {}): SocialProfileData {
  return { ...emptySocialProfile('INSTAGRAM', 'https://instagram.com/perfil'), ...overrides };
}

function niche(overrides: Partial<FilmNicheContext> = {}): FilmNicheContext {
  return { platform: 'INSTAGRAM', headline: null, bio: null, notes: null, label: null, social: null, ...overrides };
}

function context(overrides: Partial<TrailerContext> = {}): TrailerContext {
  return {
    displayName: 'Ateliê Doce',
    headline: null,
    bio: null,
    accentColor: '#0066ff',
    tasteNotes: null,
    platform: 'INSTAGRAM',
    label: 'Ver no Instagram',
    handle: 'ateliedoce',
    url: 'https://instagram.com/ateliedoce',
    preview: null,
    pageText: null,
    notes: null,
    mode: 'standard',
    social: null,
    ...overrides,
  };
}

function makeService(): TrailerService {
  return new TrailerService({ claudeModel: 'claude-test', anthropicApiKey: undefined } as unknown as AppEnv);
}

describe('filmDirectionFor por nicho', () => {
  it('confeitaria e gastronomia pedem gotas quentes descendo', () => {
    const direction = filmDirectionFor(niche({ social: profile({ category: 'Confeitaria artesanal' }) }));
    expect(direction.camera).toBe('crane-down');
    expect(direction.object).toBe('droplets');
    expect(direction.mood).toBe('warm');
  });

  it('moda e joias pedem tecido em órbita com trilha luxe', () => {
    const direction = filmDirectionFor(niche({ headline: 'Joalheria autoral e moda' }));
    expect(direction.camera).toBe('orbit-left');
    expect(direction.object).toBe('cloth');
    expect(direction.mood).toBe('luxe');
  });

  it('software e dados pedem lâminas geométricas com trilha mínima', () => {
    const direction = filmDirectionFor(niche({ social: profile({ category: 'Desenvolvedor de software' }) }));
    expect(direction.camera).toBe('dolly-in');
    expect(direction.object).toBe('shards');
    expect(direction.mood).toBe('minimal');
  });

  it('treino e esporte pedem movimento rápido e trilha driving', () => {
    const direction = filmDirectionFor(niche({ headline: 'Personal trainer de crossfit' }));
    expect(direction.camera).toBe('push-tilt');
    expect(direction.mood).toBe('driving');
    expect(direction.intensity).toBeGreaterThan(0.8);
  });

  it('bem-estar e yoga pedem grua subindo com trilha arejada', () => {
    const direction = filmDirectionFor(niche({ social: profile({ bio: 'Aulas de yoga e meditação guiada' }) }));
    expect(direction.camera).toBe('crane-up');
    expect(direction.object).toBe('blob');
    expect(direction.mood).toBe('airy');
  });

  it('fotografia e design pedem fita em órbita com trilha cinematográfica', () => {
    const direction = filmDirectionFor(niche({ headline: 'Estúdio de fotografia de produto' }));
    expect(direction.camera).toBe('orbit-right');
    expect(direction.object).toBe('ribbon');
    expect(direction.mood).toBe('cinematic');
  });

  it('advocacia e consultoria pedem esfera estável recuando', () => {
    const direction = filmDirectionFor(niche({ headline: 'Advocacia empresarial' }));
    expect(direction.camera).toBe('dolly-out');
    expect(direction.object).toBe('orb');
  });

  it('usa a plataforma quando não há texto de nicho', () => {
    expect(filmDirectionFor(niche({ platform: 'GITHUB' })).object).toBe('shards');
    expect(filmDirectionFor(niche())).toEqual(DEFAULT_FILM_DIRECTION);
  });

  it('prioriza o perfil coletado sobre os dados internos', () => {
    const direction = filmDirectionFor(niche({ social: profile({ category: 'Confeitaria' }), headline: 'Desenvolvedor de software' }));
    expect(direction.object).toBe('droplets');
  });
});

describe('scenesFromFilm', () => {
  it('deriva uma cena por beat com a primeira title e a última cta', () => {
    const film = fallbackFilm({
      name: 'Ateliê Doce',
      handle: '@ateliedoce',
      niche: 'Confeitaria artesanal',
      proofText: 'seguidores',
      proofValue: '12,4 mil',
      closing: 'Abrir Instagram',
    });
    const scenes = scenesFromFilm(film, context());
    expect(scenes).toHaveLength(film.beats.length);
    expect(scenes[0]!.kind).toBe('title');
    expect(scenes[scenes.length - 1]!.kind).toBe('cta');
    expect(scenes.every((scene) => scene.durationMs > 0)).toBe(true);
  });

  it('transforma o beat de prova em stat quando existe número coletado', () => {
    const film = fallbackFilm({ name: 'Ateliê Doce', niche: 'Confeitaria', proofText: 'seguidores', proofValue: '12,4 mil', closing: 'Abrir' });
    const scenes = scenesFromFilm(film, context({ social: profile({ followers: 12_400 }) }));
    const stat = scenes.find((scene) => scene.kind === 'stat');
    expect(stat).toBeDefined();
    expect(stat!.value).toBe(formatCount(12_400));
    expect(stat!.text).toBe('seguidores');
  });

  it('transforma o beat de prova em list quando não há número coletado', () => {
    const film = fallbackFilm({ name: 'Ateliê Doce', niche: 'Confeitaria', proofText: 'bolos, doces', proofValue: 'Sob encomenda', closing: 'Abrir' });
    const scenes = scenesFromFilm(film, context({ social: null }));
    const list = scenes.find((scene) => scene.kind === 'list');
    expect(list).toBeDefined();
    expect(list!.items!.length).toBeGreaterThan(0);
  });

  it('mantém title e cta mesmo quando o filme não traz esses beats', () => {
    const film = fallbackFilm({ niche: 'Confeitaria artesanal', offer: 'Bolos sob encomenda' });
    const scenes = scenesFromFilm(film, context());
    expect(scenes[0]!.kind).toBe('title');
    expect(scenes[scenes.length - 1]!.kind).toBe('cta');
  });
});

describe('modo clássico com filme', () => {
  it('o gerador local devolve um filme válido dentro da faixa de duração', async () => {
    const result = await makeService().generate(
      context({ social: profile({ displayName: 'Ateliê Doce', handle: 'ateliedoce', category: 'Confeitaria artesanal', followers: 12_400 }) }),
    );
    expect(result.source).toBe('local');
    const film = result.script.film;
    expect(film).not.toBeNull();
    expect(TrailerFilmSchema.safeParse(film).success).toBe(true);
    expect(film!.durationMs).toBeGreaterThanOrEqual(FILM_MIN_DURATION_MS);
    expect(film!.durationMs).toBeLessThanOrEqual(FILM_MAX_DURATION_MS);
    expect(film!.beats.length).toBeGreaterThanOrEqual(3);
    expect(film!.beats.length).toBeLessThanOrEqual(6);
    expect(film!.beats[0]!.atMs).toBe(0);
  });

  it('usa a direção do nicho no filme do gerador local', async () => {
    const result = await makeService().generate(context({ social: profile({ category: 'Confeitaria artesanal' }) }));
    expect(result.script.film!.motion.object).toBe('droplets');
    expect(result.script.film!.audio.mood).toBe('warm');
  });

  it('leva o nome do perfil e o número coletado para os beats', async () => {
    const result = await makeService().generate(
      context({ social: profile({ displayName: 'Ateliê Doce', handle: 'ateliedoce', category: 'Confeitaria artesanal', followers: 12_400 }) }),
    );
    const texts = result.script.film!.beats.map((beat) => beat.text);
    expect(texts).toContain('Ateliê Doce');
    expect(texts.some((text) => /\d/.test(text))).toBe(true);
    expect(result.script.film!.beats[result.script.film!.beats.length - 1]!.kind).toBe('close');
  });

  it('garante a sonoplastia de abertura e de fecho', async () => {
    const result = await makeService().generate(context({ social: profile({ category: 'Confeitaria artesanal' }) }));
    const film = result.script.film!;
    const closeFrom = film.durationMs - Math.floor(film.durationMs / 3);
    expect(film.audio.cues.some((cue) => cue.atMs <= 600)).toBe(true);
    expect(film.audio.cues.some((cue) => cue.atMs >= closeFrom && (cue.type === 'impact' || cue.type === 'stinger'))).toBe(true);
  });

  it('o modo hype continua sem filme', async () => {
    const result = await makeService().generate(context({ mode: 'hype', social: profile({ category: 'Confeitaria artesanal' }) }));
    expect(result.script.film).toBeNull();
    expect(result.script.mood).toBe('hype');
  });
});
