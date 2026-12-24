import { describe, expect, it } from 'vitest';
import {
  BADGE_MAX,
  CompositionRejectedError,
  FALLBACK_PALETTE,
  HEADLINE_MAX,
  ImageCompositionSchema,
  MAX_SHAPES,
  SUBHEAD_MAX,
  localComposition,
  sanitizeComposition,
  type ImageComposition,
} from './composition.schema.js';
import type { ProfileAnalysis } from './profile-insight.schema.js';

function raw(overrides: Partial<ImageComposition> = {}): ImageComposition {
  return {
    mood: 'bold',
    layout: 'stack',
    palette: ['#101014', '#F5F3EF', '#6C63FF'],
    background: { kind: 'linear', angle: 140, colorIndex: 0, accentIndex: 2 },
    kicker: 'publico',
    headline: 'Confeitaria autoral',
    subhead: 'Bolos sob encomenda',
    badge: 'novo',
    shapes: [{ kind: 'circle', x: 50, y: 50, size: 30, rotation: 0, colorIndex: 1, opacity: 0.5 }],
    texture: false,
    ...overrides,
  };
}

function analysis(overrides: Partial<ProfileAnalysis> = {}): ProfileAnalysis {
  return {
    hasEnoughMaterial: true,
    missingContext: [],
    niche: 'confeitaria artesanal',
    subNiches: [],
    positioning: 'Confeitaria autoral',
    valueProposition: 'Bolos sob encomenda com assinatura propria',
    audience: 'noivas em Sao Paulo',
    language: 'portugues do Brasil',
    toneOfVoice: 'acolhedor e direto',
    visualIdentity: 'fundos claros',
    palette: ['#F2E8DC', '#8C5A3B'],
    formats: ['carrossel'],
    themes: [],
    editorialPreferences: [],
    narrativeStructure: '',
    recognizableTraits: [],
    summary: 'Confeitaria autoral em Sao Paulo',
    ...overrides,
  };
}

describe('ImageCompositionSchema', () => {
  it('accepts a well formed spec', () => {
    expect(ImageCompositionSchema.safeParse(raw()).success).toBe(true);
  });

  it('refuses a spec with an unknown layout', () => {
    expect(ImageCompositionSchema.safeParse({ ...raw(), layout: 'carousel' }).success).toBe(false);
  });

  it('refuses a spec with an unknown shape kind', () => {
    const broken = { ...raw(), shapes: [{ ...raw().shapes[0]!, kind: 'photo' }] };
    expect(ImageCompositionSchema.safeParse(broken).success).toBe(false);
  });

  it('refuses a spec that drops a required field', () => {
    const { headline: _headline, ...missing } = raw();
    expect(ImageCompositionSchema.safeParse(missing).success).toBe(false);
  });

  it('refuses a spec where a coordinate is not a number', () => {
    const broken = { ...raw(), shapes: [{ ...raw().shapes[0]!, x: 'left' }] };
    expect(ImageCompositionSchema.safeParse(broken).success).toBe(false);
  });
});

describe('sanitizeComposition', () => {
  it('keeps only hexadecimal colors and uppercases them', () => {
    const result = sanitizeComposition(raw({ palette: ['#ffffff', 'azul petroleo', '#000000', '#ffffff'] }));
    expect(result.palette).toEqual(['#FFFFFF', '#000000']);
  });

  it('falls back to the given palette when the model sent none usable', () => {
    const result = sanitizeComposition(raw({ palette: ['azul', 'rgb(1,2,3)'] }), ['#AABBCC', '#112233']);
    expect(result.palette).toEqual(['#AABBCC', '#112233']);
  });

  it('refuses a composition with no readable headline', () => {
    expect(() => sanitizeComposition(raw({ headline: '   ' }))).toThrow(CompositionRejectedError);
    expect(() => sanitizeComposition(raw({ headline: '<<<>>>' }))).toThrow(CompositionRejectedError);
  });

  it('strips markup characters out of every string', () => {
    const result = sanitizeComposition(
      raw({ headline: 'Bolos <b>bons</b>', subhead: 'veja ${process.env.SECRET}', badge: '`backtick`' }),
    );
    for (const text of [result.headline, result.subhead ?? '', result.badge ?? '']) {
      expect(text).not.toMatch(/[<>&"'`{}$]/);
    }
  });

  it('caps every text at its own limit', () => {
    const result = sanitizeComposition(raw({ headline: 'a'.repeat(200), subhead: 'b'.repeat(500), badge: 'c'.repeat(90) }));
    expect(result.headline).toHaveLength(HEADLINE_MAX);
    expect(result.subhead).toHaveLength(SUBHEAD_MAX);
    expect(result.badge).toHaveLength(BADGE_MAX);
  });

  it('drops the shapes above the limit and clamps the ones it keeps', () => {
    const shapes = Array.from({ length: 30 }, () => ({
      kind: 'circle' as const,
      x: 9000,
      y: -40,
      size: 10_000,
      rotation: 5_000,
      colorIndex: 99,
      opacity: 12,
    }));
    const result = sanitizeComposition(raw({ shapes }));
    expect(result.shapes).toHaveLength(MAX_SHAPES);
    for (const shape of result.shapes) {
      expect(shape.x).toBeLessThanOrEqual(100);
      expect(shape.y).toBeGreaterThanOrEqual(0);
      expect(shape.size).toBeLessThanOrEqual(90);
      expect(shape.rotation).toBeLessThanOrEqual(180);
      expect(shape.opacity).toBeLessThanOrEqual(1);
      expect(shape.colorIndex).toBeLessThan(result.palette.length);
    }
  });

  it('replaces a coordinate that is not finite', () => {
    const result = sanitizeComposition(
      raw({ shapes: [{ kind: 'bar', x: Number.NaN, y: Number.POSITIVE_INFINITY, size: Number.NaN, rotation: Number.NaN, colorIndex: Number.NaN, opacity: Number.NaN }] }),
    );
    expect(Number.isFinite(result.shapes[0]!.x)).toBe(true);
    expect(Number.isFinite(result.shapes[0]!.y)).toBe(true);
    expect(Number.isFinite(result.shapes[0]!.opacity)).toBe(true);
  });

  it('keeps the background indexes inside the palette', () => {
    const result = sanitizeComposition(raw({ background: { kind: 'radial', angle: 9999, colorIndex: 42, accentIndex: 42 } }));
    expect(result.background.colorIndex).toBeLessThan(result.palette.length);
    expect(result.background.accentIndex).toBeLessThan(result.palette.length);
    expect(result.background.angle).toBeLessThanOrEqual(360);
  });
});

describe('localComposition', () => {
  it('works with no analysis at all so the feature degrades instead of breaking', () => {
    const result = localComposition(null);
    expect(result.headline).toBe('LoopGate');
    expect(result.palette).toEqual(FALLBACK_PALETTE.map((color) => color.toUpperCase()));
    expect(result.shapes.length).toBeGreaterThan(0);
  });

  it('is deterministic for the same analysis', () => {
    expect(localComposition(analysis())).toEqual(localComposition(analysis()));
  });

  it('borrows the palette and the copy from the analysis', () => {
    const result = localComposition(analysis());
    expect(result.palette).toContain('#F2E8DC');
    expect(result.headline).toBe('confeitaria artesanal');
    expect(result.kicker).toBe('noivas em Sao Paulo');
  });

  it('reads the mood from the tone of voice', () => {
    expect(localComposition(analysis({ toneOfVoice: 'tecnico e direto, para devs' })).mood).toBe('tech');
    expect(localComposition(analysis({ toneOfVoice: 'sofisticado e premium' })).mood).toBe('elegant');
  });
});
