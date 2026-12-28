import { describe, expect, it, vi } from 'vitest';
import type { AppEnv } from '../../config/env.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { AD_COPY_MAX_CHARS, CampaignCopyService, validAdCopy, type CopyBriefing } from './campaign-copy.service.js';
import { LaunchPreconditionError } from './launch.plan.js';

function briefing(overrides: Partial<CopyBriefing> = {}): CopyBriefing {
  return {
    id: 'camp-1',
    language: 'pt',
    city: 'São Paulo',
    region: null,
    adCopy: null,
    aiCopyAllowed: true,
    aiAdCopy: null,
    user: {
      profile: {
        username: 'ana',
        displayName: 'Ana Confeitaria',
        headline: 'Bolos sob encomenda',
        bio: 'Bolos artesanais em Pinheiros.',
        tasteNotes: null,
        links: [{ platform: 'INSTAGRAM', label: null, handle: '@anaconfeita' }],
      },
    },
    ...overrides,
  };
}

const channel = { channel: 'INSTAGRAM', objective: 'TRAFFIC' } as const;

function harness(options: { apiKey?: string; answers?: string[] } = {}) {
  const prisma = { campaign: { update: vi.fn(async () => ({})) } };
  const env = { anthropicApiKey: options.apiKey, claudeModel: 'claude-opus-5' } as AppEnv;
  const service = new CampaignCopyService(prisma as unknown as PrismaService, env);
  const create = vi.fn();
  for (const answer of options.answers ?? []) {
    create.mockResolvedValueOnce({ stop_reason: 'end_turn', content: [{ type: 'text', text: answer }] });
  }
  (service as unknown as { client: unknown }).client = options.apiKey ? { messages: { create } } : null;
  return { service, prisma, create };
}

describe('validAdCopy', () => {
  it('keeps the first clean line and strips wrapping quotes', () => {
    expect(validAdCopy('"Bolos artesanais em Pinheiros, com encomenda pelo direct."\nexplicação extra')).toBe(
      'Bolos artesanais em Pinheiros, com encomenda pelo direct.',
    );
  });

  it('rejects text that breaks the platform rules', () => {
    expect(validAdCopy('')).toBeNull();
    expect(validAdCopy('Resultado garantido para o seu negócio')).toBeNull();
    expect(validAdCopy('Bolos \u2014 encomende já')).toBeNull();
    expect(validAdCopy('x'.repeat(AD_COPY_MAX_CHARS + 1))).toBeNull();
  });
});

describe('CampaignCopyService', () => {
  it('returns the text the advertiser wrote without touching the model', async () => {
    const { service, prisma, create } = harness({ apiKey: 'key', answers: ['nunca usado'] });

    const outcome = await service.resolve(briefing({ adCopy: '  Conheça a minha página  ' }), channel);

    expect(outcome).toEqual({ text: 'Conheça a minha página', source: 'written' });
    expect(create).not.toHaveBeenCalled();
    expect(prisma.campaign.update).not.toHaveBeenCalled();
  });

  it('refuses when there is no text and the AI was not authorised', async () => {
    const { service } = harness({ apiKey: 'key' });

    await expect(service.resolve(briefing({ aiCopyAllowed: false }), channel)).rejects.toBeInstanceOf(LaunchPreconditionError);
  });

  it('reuses the text generated on a previous attempt', async () => {
    const { service, create, prisma } = harness({ apiKey: 'key', answers: ['outro texto'] });

    const outcome = await service.resolve(briefing({ aiAdCopy: 'Texto já gravado.' }), channel);

    expect(outcome).toEqual({ text: 'Texto já gravado.', source: 'stored' });
    expect(create).not.toHaveBeenCalled();
    expect(prisma.campaign.update).not.toHaveBeenCalled();
  });

  it('asks Claude, validates the answer and persists it on the campaign', async () => {
    const { service, create, prisma } = harness({ apiKey: 'key', answers: ['Bolos artesanais em Pinheiros, encomende pelo direct.'] });

    const outcome = await service.resolve(briefing(), channel);

    expect(outcome).toEqual({ text: 'Bolos artesanais em Pinheiros, encomende pelo direct.', source: 'claude' });
    expect(create).toHaveBeenCalledTimes(1);
    const request = create.mock.calls[0]?.[0] as { model: string; messages: { content: string }[] };
    expect(request.model).toBe('claude-opus-5');
    expect(request.messages[0]?.content).toContain('Ana Confeitaria');
    expect(request.messages[0]?.content).toContain('Idioma do texto: pt');
    expect(prisma.campaign.update).toHaveBeenCalledWith({
      where: { id: 'camp-1' },
      data: expect.objectContaining({ aiAdCopy: 'Bolos artesanais em Pinheiros, encomende pelo direct.', aiAdCopyModel: 'claude-opus-5' }),
    });
  });

  it('asks again once when the first answer breaks a rule', async () => {
    const { service, create } = harness({
      apiKey: 'key',
      answers: ['Resultado garantido em uma semana', 'Bolos artesanais com entrega em Pinheiros.'],
    });

    const outcome = await service.resolve(briefing(), channel);

    expect(outcome.source).toBe('claude');
    expect(outcome.text).toBe('Bolos artesanais com entrega em Pinheiros.');
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('falls back to the per-language default when the model never produces a valid line', async () => {
    const { service, create, prisma } = harness({ apiKey: 'key', answers: ['Garantido!!!', 'Garantido!!!'] });

    const outcome = await service.resolve(briefing({ language: 'en' }), channel);

    expect(outcome.source).toBe('fallback');
    expect(outcome.text).toContain('single link');
    expect(create).toHaveBeenCalledTimes(2);
    expect(prisma.campaign.update).toHaveBeenCalledWith({
      where: { id: 'camp-1' },
      data: expect.objectContaining({ aiAdCopy: outcome.text, aiAdCopyModel: null }),
    });
  });

  it('falls back without calling the network when there is no API key', async () => {
    const { service, create } = harness();

    const outcome = await service.resolve(briefing(), channel);

    expect(service.claudeEnabled).toBe(false);
    expect(outcome.source).toBe('fallback');
    expect(create).not.toHaveBeenCalled();
  });
});
