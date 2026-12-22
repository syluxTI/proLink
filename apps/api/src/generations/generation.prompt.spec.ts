import { describe, expect, it } from 'vitest';
import { PROMPT_MAX_CHARS, buildGenerationPrompt, insightGaps, readInsight } from './generation.prompt.js';
import { insufficientAnalysis, sanitizeAnalysis, type ProfileAnalysis } from './profile-insight.schema.js';
import type { MediaKind } from '../generated/prisma/enums.js';

function analysis(overrides: Partial<ProfileAnalysis> = {}): ProfileAnalysis {
  return {
    hasEnoughMaterial: true,
    missingContext: [],
    niche: 'confeitaria artesanal',
    subNiches: ['bolos de casamento', 'doces finos'],
    positioning: 'Confeitaria autoral com ingredientes locais',
    valueProposition: 'Bolos sob encomenda com assinatura propria',
    audience: 'noivas de 25 a 40 anos em Sao Paulo',
    language: 'portugues do Brasil, informal',
    toneOfVoice: 'acolhedor e direto',
    visualIdentity: 'fundos claros com luz natural',
    palette: ['#F2E8DC', '#8C5A3B'],
    formats: ['carrossel', 'bastidores'],
    themes: ['processo artesanal'],
    editorialPreferences: ['sem texto sobre a foto'],
    narrativeStructure: 'bastidor, resultado, convite',
    recognizableTraits: ['mesa de madeira'],
    summary: 'Confeitaria autoral em Sao Paulo',
    ...overrides,
  };
}

describe('buildGenerationPrompt', () => {
  it('anchors the prompt on niche, language, palette and positioning', () => {
    const prompt = buildGenerationPrompt('IMAGE' as MediaKind, analysis());
    expect(prompt).toContain('Nicho: confeitaria artesanal');
    expect(prompt).toContain('Posicionamento: Confeitaria autoral com ingredientes locais');
    expect(prompt).toContain('Público-alvo: noivas de 25 a 40 anos em Sao Paulo');
    expect(prompt).toContain('Tom de voz: acolhedor e direto');
    expect(prompt).toContain('Paleta obrigatória: #F2E8DC, #8C5A3B');
    expect(prompt).toContain('Temas predominantes: processo artesanal');
    expect(prompt).toContain('O que torna o conteúdo reconhecível: mesa de madeira');
  });

  it('asks for a vertical video when the job is a video', () => {
    expect(buildGenerationPrompt('VIDEO' as MediaKind, analysis())).toContain('vídeo curto vertical');
  });

  it('includes the creator brief when there is one', () => {
    expect(buildGenerationPrompt('IMAGE' as MediaKind, analysis(), '  foto do bolo de limão  ')).toContain(
      'Pedido do criador: foto do bolo de limão',
    );
  });

  it('skips the fields the analysis could not fill instead of inventing them', () => {
    const prompt = buildGenerationPrompt('IMAGE' as MediaKind, analysis({ palette: [], themes: [], valueProposition: '' }));
    expect(prompt).not.toContain('Paleta obrigatória');
    expect(prompt).not.toContain('Temas predominantes');
    expect(prompt).not.toContain('Proposta de valor');
  });

  it('stays within the provider prompt budget', () => {
    const long = analysis({ positioning: 'a'.repeat(5000) });
    expect(buildGenerationPrompt('IMAGE' as MediaKind, long).length).toBeLessThanOrEqual(PROMPT_MAX_CHARS);
  });
});

describe('readInsight', () => {
  it('reads a stored analysis back', () => {
    const stored = readInsight({ raw: { analysis: analysis(), material: { gaps: [] } }, summary: 'ok' });
    expect(stored.usable).toBe(true);
    expect(stored.analysis?.niche).toBe('confeitaria artesanal');
    expect(stored.gaps).toEqual([]);
  });

  it('reports the gaps when the analysis is not usable', () => {
    const stored = readInsight({
      raw: { analysis: insufficientAnalysis(['cole 3 legendas recentes']), material: { gaps: ['sem material'] } },
      summary: 'Material insuficiente',
    });
    expect(stored.usable).toBe(false);
    expect(stored.gaps).toEqual(['cole 3 legendas recentes']);
  });

  it('falls back to the material gaps when Claude listed none', () => {
    const stored = readInsight({
      raw: { analysis: insufficientAnalysis([]), material: { gaps: ['informe a URL do perfil'] } },
      summary: 'Material insuficiente',
    });
    expect(stored.gaps).toEqual(['informe a URL do perfil']);
  });

  it('treats an unreadable insight as not usable', () => {
    const stored = readInsight({ raw: { analysis: { niche: 1 } }, summary: '' });
    expect(stored.usable).toBe(false);
    expect(stored.analysis).toBeNull();
  });
});

describe('insightGaps', () => {
  it('is empty when the analysis can drive a generation', () => {
    expect(insightGaps({ raw: { analysis: analysis() }, summary: '' })).toEqual([]);
  });

  it('always names something the user can send', () => {
    expect(insightGaps({ raw: {}, summary: '' }).length).toBeGreaterThan(0);
  });
});

describe('sanitizeAnalysis', () => {
  it('keeps only real hex colors in the palette', () => {
    expect(sanitizeAnalysis(analysis({ palette: ['#f2e8dc', 'bege', '#123'] })).palette).toEqual(['#F2E8DC']);
  });

  it('drops duplicates and empty items from the lists', () => {
    expect(sanitizeAnalysis(analysis({ formats: ['carrossel', 'carrossel', '  '] })).formats).toEqual(['carrossel']);
  });
});
