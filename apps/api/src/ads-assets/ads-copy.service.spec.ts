import { beforeEach, describe, expect, it, vi } from 'vitest';

const create = vi.fn();

vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = { create };
  },
}));

const { ADS_COPY_SYSTEM_PROMPT, AdsCopyService } = await import('./ads-copy.service.js');

import { ADS_COPY_LIMITS, countChars } from './ads-copy.rules.js';
import type { AppEnv } from '../config/env.js';
import type { AdsCopyAssets, AdsCopyContext } from './ads-copy.types.js';

function env(overrides: Partial<AppEnv> = {}): AppEnv {
  return { anthropicApiKey: 'sk-test', claudeModel: 'claude-opus-5', ...overrides } as AppEnv;
}

function context(overrides: Partial<AdsCopyContext> = {}): AdsCopyContext {
  return {
    displayName: 'Studio Lumen',
    profileHeadline: 'Fotografia de casamento',
    bio: 'Studio de fotografia em Curitiba. Atendemos casamentos e ensaios de familia com luz natural.',
    tasteNotes: 'tons quentes e cenas espontaneas',
    socialLinks: [{ platform: 'Instagram', handle: '@studiolumen' }],
    publicUrl: 'https://prolink.app/studiolumen',
    campaignGoal: 'agendar ensaios',
    city: 'Curitiba',
    region: 'Parana',
    language: 'pt-BR',
    ...overrides,
  };
}

function reply(payload: unknown): unknown {
  return {
    stop_reason: 'end_turn',
    content: [{ type: 'text', text: `Claro, aqui vai:\n\`\`\`json\n${JSON.stringify(payload)}\n\`\`\`` }],
  };
}

const goodPayload = {
  headlines: [
    'Ensaios em Curitiba',
    'Fotografia de casamento',
    'Studio Lumen',
    'Luz natural e leveza',
    'Agende seu ensaio',
  ],
  longHeadlines: [
    'Fotografia de casamento com luz natural em Curitiba e regiao',
    'Studio Lumen registra casamentos e ensaios de familia em Curitiba',
  ],
  descriptions: [
    'Ensaios de casamento em Curitiba.',
    'Fotografia de casamento e de familia com luz natural e cenas espontaneas.',
    'Veja o trabalho do Studio Lumen e agende uma conversa sobre o seu ensaio.',
  ],
  businessName: 'Studio Lumen',
};

function expectWithinLimits(assets: AdsCopyAssets): void {
  expect(assets.headlines).toHaveLength(5);
  expect(assets.longHeadlines).toHaveLength(2);
  expect(assets.descriptions).toHaveLength(3);
  for (const headline of assets.headlines) {
    expect(countChars(headline)).toBeGreaterThan(0);
    expect(countChars(headline)).toBeLessThanOrEqual(ADS_COPY_LIMITS.headline);
  }
  for (const long of assets.longHeadlines) {
    expect(countChars(long)).toBeLessThanOrEqual(ADS_COPY_LIMITS.longHeadline);
  }
  expect(countChars(assets.descriptions[0]!)).toBeLessThanOrEqual(ADS_COPY_LIMITS.firstDescription);
  expect(countChars(assets.descriptions[1]!)).toBeLessThanOrEqual(ADS_COPY_LIMITS.description);
  expect(countChars(assets.descriptions[2]!)).toBeLessThanOrEqual(ADS_COPY_LIMITS.description);
  expect(countChars(assets.businessName)).toBeGreaterThan(0);
  expect(countChars(assets.businessName)).toBeLessThanOrEqual(ADS_COPY_LIMITS.businessName);
  expect(new Set(assets.headlines).size).toBe(assets.headlines.length);
}

describe('AdsCopyService', () => {
  beforeEach(() => {
    create.mockReset();
  });

  it('keeps the set the model wrote when every item is inside the limits', async () => {
    create.mockResolvedValue(reply(goodPayload));
    const result = await new AdsCopyService(env()).generate(context());
    expect(result.source).toBe('claude');
    expect(result.model).toBe('claude-opus-5');
    expect(result.rounds).toBe(1);
    expect(result.filledByRule).toEqual({ headlines: 0, longHeadlines: 0, descriptions: 0, businessName: false });
    expectWithinLimits(result.assets);
    expect(result.assets.headlines).toEqual(goodPayload.headlines);
    expect(result.assets.businessName).toBe('Studio Lumen');
    expect(result.assets.descriptions[0]).toBe('Ensaios de casamento em Curitiba.');
    expect(create).toHaveBeenCalledTimes(1);
    const call = create.mock.calls[0]![0] as { model: string; system: string };
    expect(call.model).toBe('claude-opus-5');
    expect(call.system).toBe(ADS_COPY_SYSTEM_PROMPT);
    expect(call.system).toContain('30 caracteres');
  });

  it('asks for a correction round when the model blows the character limit', async () => {
    create
      .mockResolvedValueOnce(
        reply({
          ...goodPayload,
          headlines: [
            'Fotografia de casamento com luz natural em Curitiba',
            'O melhor studio de fotografia de casamento da cidade',
            'Ensaios de familia espontaneos feitos em Curitiba e regiao',
            'Studio Lumen fotografia autoral de casamento',
            'Agende agora o seu ensaio de casamento com a gente',
          ],
        }),
      )
      .mockResolvedValueOnce(reply(goodPayload));
    const result = await new AdsCopyService(env()).generate(context());
    expect(create).toHaveBeenCalledTimes(2);
    expect(result.rounds).toBe(2);
    expect(result.source).toBe('claude');
    expect(result.filledByRule.headlines).toBe(0);
    expect(result.assets.headlines).toEqual(goodPayload.headlines);
    expectWithinLimits(result.assets);
    const second = create.mock.calls[1]![0] as { messages: { role: string; content: string }[] };
    expect(second.messages).toHaveLength(3);
    expect(second.messages[1]!.role).toBe('assistant');
    expect(second.messages[2]!.content).toContain('headline(s) com no máximo 30 caracteres');
    expect(second.messages[2]!.content).toContain('caracteres e ainda falta caber em');
  });

  it('completes with the rule based fallback when the model fails', async () => {
    create.mockRejectedValue(new Error('rede caiu'));
    const result = await new AdsCopyService(env()).generate(context());
    expect(result.source).toBe('fallback');
    expect(result.model).toBeNull();
    expect(result.filledByRule.headlines).toBe(5);
    expect(result.filledByRule.businessName).toBe(true);
    expectWithinLimits(result.assets);
    expect(result.assets.headlines).toContain('Studio Lumen');
    expect(result.assets.businessName).toBe('Studio Lumen');
  });

  it('completes with the fallback when the answer is not JSON at all', async () => {
    create.mockResolvedValue({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'nao consegui, desculpe' }] });
    const result = await new AdsCopyService(env()).generate(context());
    expect(result.rejected).toContain('a resposta do modelo não continha um JSON legível');
    expectWithinLimits(result.assets);
  });

  it('drops forbidden promises and superlatives even when they fit the limit', async () => {
    create.mockResolvedValue(
      reply({
        headlines: ['Resultado garantido', '100% de satisfacao', 'Numero 1 em Curitiba', 'Ensaios em Curitiba', 'Studio Lumen'],
        longHeadlines: [
          'O melhor studio de fotografia de casamento de Curitiba e regiao',
          'Studio Lumen registra casamentos e ensaios de familia em Curitiba',
        ],
        descriptions: [
          'Ganhe dinheiro facil com fotos.',
          'Fotografia de casamento e de familia com luz natural e cenas espontaneas.',
          'Veja o trabalho do Studio Lumen e agende uma conversa sobre o seu ensaio.',
        ],
        businessName: 'Studio Lumen numero 1',
      }),
    );
    const result = await new AdsCopyService(env()).generate(context());
    expectWithinLimits(result.assets);
    const all = [...result.assets.headlines, ...result.assets.longHeadlines, ...result.assets.descriptions, result.assets.businessName];
    for (const item of all) {
      expect(item.toLowerCase()).not.toContain('garantido');
      expect(item).not.toContain('100%');
      expect(item.toLowerCase()).not.toContain('numero 1');
      expect(item.toLowerCase()).not.toContain('dinheiro facil');
      expect(item.toLowerCase()).not.toContain('o melhor');
    }
    expect(result.rejected.some((reason) => reason.includes('garantido'))).toBe(true);
    expect(result.rejected.some((reason) => reason.includes('100%'))).toBe(true);
    expect(result.source).toBe('claude+fallback');
    expect(result.assets.businessName).toBe('Studio Lumen');
  });

  it('never calls the model without a key and still returns a valid set', async () => {
    const service = new AdsCopyService(env({ anthropicApiKey: undefined }));
    expect(service.claudeEnabled).toBe(false);
    const result = await service.generate(context());
    expect(create).not.toHaveBeenCalled();
    expect(result.source).toBe('fallback');
    expectWithinLimits(result.assets);
  });

  it('writes in the campaign language when it is not portuguese', async () => {
    create.mockRejectedValue(new Error('rede caiu'));
    const result = await new AdsCopyService(env()).generate({
      displayName: 'Studio Lumen',
      language: 'en-US',
    });
    expect(result.language).toBe('en-US');
    expectWithinLimits(result.assets);
    expect(result.assets.headlines).toContain('Get in touch');
    expect(result.assets.headlines.join(' ')).not.toContain('Conheça');
  });

  it('refuses a profile without a display name', async () => {
    await expect(new AdsCopyService(env()).generate(context({ displayName: '   ' }))).rejects.toThrow(
      'nome de exibição',
    );
  });

  it('throws a clear error when not even the fallback fits the limits', async () => {
    const service = new AdsCopyService(env({ anthropicApiKey: undefined }));
    await expect(
      service.generate({
        displayName: 'Hospitalizacaoprofissionalizanteinternacionalizada',
        language: 'de-DE',
      }),
    ).rejects.toThrow('Performance Max');
    expect(create).not.toHaveBeenCalled();
  });
});
