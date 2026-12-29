import { describe, expect, it } from 'vitest';
import type { Platform } from '../generated/prisma/enums.js';
import { emptySocialProfile, type SocialProfileData } from '../social/social-profile.types.js';
import {
  TRAILER_TYPEFACES,
  TrailerScriptSchema,
  normalizeStoredTrailer,
  resolveTypeface,
  sanitizeTrailer,
  type TrailerScene,
  type TrailerScript,
} from './trailer.schema.js';
import { MIN_SCENE_MS_BY_MODE, typefaceFor, type TrailerContext } from './trailer.service.js';

const PALETTE = ['#101010', '#D62976'];

type NicheContext = Pick<TrailerContext, 'platform' | 'headline' | 'bio' | 'notes' | 'label'> & { social?: SocialProfileData | null };

function niche(overrides: Partial<NicheContext> = {}): NicheContext {
  return { platform: 'INSTAGRAM', headline: null, bio: null, notes: null, label: null, social: null, ...overrides };
}

function profile(overrides: Partial<SocialProfileData> = {}): SocialProfileData {
  return { ...emptySocialProfile('INSTAGRAM', 'https://instagram.com/perfil'), ...overrides };
}

function scene(text: string, kind: TrailerScene['kind'] = 'statement', durationMs = 2400): TrailerScene {
  return { kind, text, sub: null, items: null, value: null, emoji: null, media: null, mediaFit: null, durationMs };
}

function script(mood: TrailerScript['mood'], typeface?: TrailerScript['typeface']): TrailerScript {
  return {
    mood,
    typeface,
    palette: PALETTE,
    headline: 'Perfil',
    tagline: 'Perfil na rede',
    scenes: [scene('Perfil', 'title', 2800), scene('o que faz'), scene('prova', 'stat'), scene('Abrir', 'cta')],
    hashtags: [],
  };
}

const standardLimits = { target: 'nonskippable' as const, minSceneMs: MIN_SCENE_MS_BY_MODE.standard };

describe('typefaceFor por nicho', () => {
  it('escolhe mono para programação e dados', () => {
    expect(typefaceFor(niche({ social: profile({ category: 'Desenvolvedor de software' }) }))).toBe('mono');
    expect(typefaceFor(niche({ headline: 'Engenheiro de dados' }))).toBe('mono');
  });

  it('escolhe geometric para tecnologia e design de produto', () => {
    expect(typefaceFor(niche({ social: profile({ category: 'Startup de tecnologia' }) }))).toBe('geometric');
    expect(typefaceFor(niche({ headline: 'Designer de produto' }))).toBe('geometric');
  });

  it('escolhe editorial para jornalismo e newsletter', () => {
    expect(typefaceFor(niche({ social: profile({ category: 'Jornalista' }) }))).toBe('editorial');
    expect(typefaceFor(niche({ social: profile({ bio: 'Escrevo uma newsletter semanal' }) }))).toBe('editorial');
  });

  it('escolhe serif para advocacia, consultoria e academia', () => {
    expect(typefaceFor(niche({ social: profile({ category: 'Advocacia trabalhista' }) }))).toBe('serif');
    expect(typefaceFor(niche({ social: profile({ category: 'Consultoria financeira' }) }))).toBe('serif');
    expect(typefaceFor(niche({ social: profile({ bio: 'Professor e pesquisa acadêmica' }) }))).toBe('serif');
  });

  it('escolhe rounded para saúde, bem-estar e comida casual', () => {
    expect(typefaceFor(niche({ social: profile({ category: 'Nutricionista infantil' }) }))).toBe('rounded');
    expect(typefaceFor(niche({ social: profile({ category: 'Hamburgueria' }) }))).toBe('rounded');
  });

  it('escolhe condensed para esporte, treino e promoções', () => {
    expect(typefaceFor(niche({ social: profile({ category: 'Personal trainer e crossfit' }) }))).toBe('condensed');
    expect(typefaceFor(niche({ social: profile({ bio: 'Promoções todo dia' }) }))).toBe('condensed');
  });

  it('escolhe handwritten para artesanato, confeitaria e casamento', () => {
    expect(typefaceFor(niche({ social: profile({ category: 'Confeitaria artesanal' }) }))).toBe('handwritten');
    expect(typefaceFor(niche({ social: profile({ bio: 'Flores e decoração de casamento' }) }))).toBe('handwritten');
  });

  it('escolhe luxury para moda, joias e estética', () => {
    expect(typefaceFor(niche({ social: profile({ category: 'Joalheria' }) }))).toBe('luxury');
    expect(typefaceFor(niche({ social: profile({ category: 'Clínica de estética' }) }))).toBe('luxury');
    expect(typefaceFor(niche({ social: profile({ bio: 'Moda autoral' }) }))).toBe('luxury');
  });

  it('cai no grotesk neutro quando nada identifica o nicho', () => {
    expect(typefaceFor(niche({ social: profile({ bio: 'Por aqui todo dia' }) }))).toBe('grotesk');
    expect(typefaceFor(niche())).toBe('grotesk');
  });

  it('usa a plataforma quando não há texto nenhum', () => {
    expect(typefaceFor(niche({ platform: 'GITHUB' }))).toBe('mono');
    expect(typefaceFor(niche({ platform: 'SUBSTACK' }))).toBe('editorial');
    expect(typefaceFor(niche({ platform: 'TIKTOK' }))).toBe('condensed');
  });

  it('dá prioridade ao perfil coletado sobre o perfil interno', () => {
    const context = niche({ social: profile({ category: 'Confeitaria artesanal' }), headline: 'Desenvolvedor de software' });
    expect(typefaceFor(context)).toBe('handwritten');
  });

  it('só devolve valores da lista oficial', () => {
    const platforms: Platform[] = ['INSTAGRAM', 'GITHUB', 'LINKEDIN', 'TIKTOK', 'WEBSITE', 'PINTEREST'];
    for (const platform of platforms) {
      expect(TRAILER_TYPEFACES).toContain(typefaceFor(niche({ platform })));
    }
  });
});

describe('fallback de typeface por mood', () => {
  it('usa o mapa de mood quando o typeface está ausente', () => {
    const expected: Array<[TrailerScript['mood'], string]> = [
      ['hype', 'condensed'],
      ['bold', 'geometric'],
      ['tech', 'mono'],
      ['elegant', 'serif'],
      ['calm', 'grotesk'],
      ['warm', 'rounded'],
      ['playful', 'rounded'],
    ];
    for (const [mood, typeface] of expected) {
      expect(sanitizeTrailer(script(mood), PALETTE, standardLimits).typeface).toBe(typeface);
    }
  });

  it('descarta typeface inválido e cai no fallback por mood', () => {
    const invalid = { ...script('tech'), typeface: 'comic' as unknown as TrailerScript['typeface'] };
    expect(sanitizeTrailer(invalid, PALETTE, standardLimits).typeface).toBe('mono');
    const empty = { ...script('warm'), typeface: '' as unknown as TrailerScript['typeface'] };
    expect(sanitizeTrailer(empty, PALETTE, standardLimits).typeface).toBe('rounded');
  });

  it('mantém o typeface quando ele é válido', () => {
    expect(sanitizeTrailer(script('calm', 'luxury'), PALETTE, standardLimits).typeface).toBe('luxury');
  });

  it('lê script antigo sem o campo typeface sem quebrar', () => {
    const legacy = {
      mood: 'elegant',
      palette: PALETTE,
      headline: 'Perfil',
      tagline: 'Perfil na rede',
      hashtags: [],
      scenes: [
        { kind: 'title', text: 'Perfil', sub: null, items: null, value: null, emoji: null, durationMs: 2800 },
        { kind: 'statement', text: 'o que faz', sub: null, items: null, value: null, emoji: null, durationMs: 2400 },
        { kind: 'stat', text: 'prova', sub: null, items: null, value: null, emoji: null, durationMs: 2400 },
        { kind: 'cta', text: 'Abrir', sub: null, items: null, value: null, emoji: null, durationMs: 2400 },
      ],
    };
    const parsed = TrailerScriptSchema.safeParse(legacy);
    expect(parsed.success).toBe(true);
    const data = parsed.data!;
    expect(data.typeface).toBeUndefined();

    const stored = normalizeStoredTrailer(data);
    expect(stored.scenes).toHaveLength(4);
    expect(stored.typeface).toBeUndefined();

    expect(sanitizeTrailer(data, PALETTE, standardLimits).typeface).toBe('serif');
  });

  it('resolveTypeface normaliza qualquer entrada', () => {
    expect(resolveTypeface('mono', 'calm')).toBe('mono');
    expect(resolveTypeface(undefined, 'hype')).toBe('condensed');
    expect(resolveTypeface(null, 'bold')).toBe('geometric');
    expect(resolveTypeface(42, 'playful')).toBe('rounded');
  });
});
