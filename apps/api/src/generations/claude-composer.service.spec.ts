import { beforeEach, describe, expect, it, vi } from 'vitest';

const parse = vi.fn();

vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = { parse };
  },
}));

const { COMPOSER_SYSTEM_PROMPT, ClaudeComposerService } = await import('./claude-composer.service.js');

import type { AppEnv } from '../config/env.js';
import type { ImageComposition } from './composition.schema.js';
import type { ProfileAnalysis } from './profile-insight.schema.js';

function env(overrides: Partial<AppEnv> = {}): AppEnv {
  return { anthropicApiKey: 'sk-test', claudeModel: 'claude-opus-5', ...overrides } as AppEnv;
}

function analysis(overrides: Partial<ProfileAnalysis> = {}): ProfileAnalysis {
  return {
    hasEnoughMaterial: true,
    missingContext: [],
    niche: 'confeitaria artesanal',
    subNiches: [],
    positioning: 'Confeitaria autoral',
    valueProposition: 'Bolos sob encomenda',
    audience: 'noivas em Sao Paulo',
    language: 'portugues do Brasil',
    toneOfVoice: 'acolhedor',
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

function authored(overrides: Partial<ImageComposition> = {}): ImageComposition {
  return {
    mood: 'warm',
    layout: 'frame',
    palette: ['#2B1B12', '#F7EEE4', '#C98A5B'],
    background: { kind: 'radial', angle: 120, colorIndex: 0, accentIndex: 2 },
    kicker: 'noivas em Sao Paulo',
    headline: 'Bolos com assinatura',
    subhead: 'Encomendas com ingredientes locais',
    badge: 'carrossel',
    shapes: [{ kind: 'arc', x: 40, y: 60, size: 40, rotation: 10, colorIndex: 2, opacity: 0.4 }],
    texture: true,
    ...overrides,
  };
}

const request = { jobId: 'job-1', prompt: 'Nicho: confeitaria artesanal', analysis: analysis() };

describe('ClaudeComposerService', () => {
  beforeEach(() => {
    parse.mockReset();
  });

  it('uses the composition Claude authored', async () => {
    parse.mockResolvedValue({ stop_reason: 'end_turn', parsed_output: authored() });
    const result = await new ClaudeComposerService(env()).compose(request);
    expect(result.source).toBe('claude');
    expect(result.model).toBe('claude-opus-5');
    expect(result.composition.headline).toBe('Bolos com assinatura');
    expect(result.composition.palette).toEqual(['#2B1B12', '#F7EEE4', '#C98A5B']);
  });

  it('asks Claude for a structured spec and never for an image', async () => {
    parse.mockResolvedValue({ stop_reason: 'end_turn', parsed_output: authored() });
    await new ClaudeComposerService(env()).compose(request);
    const call = parse.mock.calls[0]![0] as { model: string; system: string; output_config: { format: unknown } };
    expect(call.model).toBe('claude-opus-5');
    expect(call.system).toBe(COMPOSER_SYSTEM_PROMPT);
    expect(call.output_config.format).toBeTruthy();
    expect(call.system).toContain('VETORIAIS');
  });

  it('sanitizes what Claude sent before anything is drawn', async () => {
    parse.mockResolvedValue({
      stop_reason: 'end_turn',
      parsed_output: authored({
        headline: 'Bolos <script>alert(1)</script>',
        palette: ['#2B1B12', 'marrom'],
        shapes: [{ kind: 'circle', x: 999, y: 999, size: 999, rotation: 999, colorIndex: 999, opacity: 9 }],
      }),
    });
    const result = await new ClaudeComposerService(env()).compose(request);
    expect(result.composition.headline).not.toContain('<');
    expect(result.composition.palette.every((color) => /^#[0-9A-F]{6}$/.test(color))).toBe(true);
    expect(result.composition.shapes[0]!.x).toBeLessThanOrEqual(100);
  });

  it('falls back to the local composition when the answer does not parse', async () => {
    parse.mockResolvedValue({ stop_reason: 'end_turn', parsed_output: null });
    const result = await new ClaudeComposerService(env()).compose(request);
    expect(result.source).toBe('local');
    expect(result.model).toBeNull();
    expect(result.composition.headline).toBe('confeitaria artesanal');
  });

  it('falls back to the local composition when Claude refuses', async () => {
    parse.mockResolvedValue({ stop_reason: 'refusal', stop_details: { category: 'policy' }, parsed_output: authored() });
    const result = await new ClaudeComposerService(env()).compose(request);
    expect(result.source).toBe('local');
  });

  it('falls back to the local composition when the call itself blows up', async () => {
    parse.mockRejectedValue(new Error('rede caiu'));
    const result = await new ClaudeComposerService(env()).compose(request);
    expect(result.source).toBe('local');
  });

  it('falls back when Claude sends a spec with no usable color or headline', async () => {
    parse.mockResolvedValue({ stop_reason: 'end_turn', parsed_output: authored({ headline: '   ' }) });
    const result = await new ClaudeComposerService(env()).compose(request);
    expect(result.source).toBe('local');
    expect(result.composition.headline).toBe('confeitaria artesanal');
  });

  it('never calls Claude without a key and still returns a composition', async () => {
    const service = new ClaudeComposerService(env({ anthropicApiKey: undefined }));
    expect(service.claudeEnabled).toBe(false);
    const result = await service.compose(request);
    expect(parse).not.toHaveBeenCalled();
    expect(result.source).toBe('local');
    expect(result.composition.palette).toContain('#F2E8DC');
  });

  it('still returns a composition without a key and without an analysis', async () => {
    const result = await new ClaudeComposerService(env({ anthropicApiKey: undefined })).compose({
      jobId: 'job-2',
      prompt: 'sem contexto',
      analysis: null,
    });
    expect(result.composition.headline).toBe('LoopGate');
  });
});
