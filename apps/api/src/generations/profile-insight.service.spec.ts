import { ServiceUnavailableException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const parse = vi.fn();

vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = { parse };
  },
}));

const {
  MIN_MATERIAL_CHARS,
  ProfileInsightService,
  isScrapeBlocked,
  materialHash,
} = await import('./profile-insight.service.js');

import type { AppEnv } from '../config/env.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { PreviewService } from '../trailers/preview.service.js';
import type { ProfileInsight } from '../generated/prisma/client.js';
import type { ProfileAnalysis } from './profile-insight.schema.js';

const USER = '11111111-1111-4111-8111-111111111111';
const LONG_TEXT = 'Confeitaria artesanal em Sao Paulo, bolos sob encomenda com ingredientes locais. '.repeat(4);

function env(overrides: Partial<AppEnv> = {}): AppEnv {
  return { anthropicApiKey: 'sk-test', claudeModel: 'claude-opus-5', ...overrides } as AppEnv;
}

function analysis(overrides: Partial<ProfileAnalysis> = {}): ProfileAnalysis {
  return {
    hasEnoughMaterial: true,
    missingContext: [],
    niche: 'confeitaria artesanal',
    subNiches: ['bolos de casamento'],
    positioning: 'Confeitaria autoral',
    valueProposition: 'Bolos sob encomenda',
    audience: 'noivas em Sao Paulo',
    language: 'portugues do Brasil',
    toneOfVoice: 'acolhedor',
    visualIdentity: 'luz natural',
    palette: ['#f2e8dc', 'azul'],
    formats: ['carrossel'],
    themes: ['processo artesanal'],
    editorialPreferences: ['sem texto sobre a foto'],
    narrativeStructure: 'bastidor, resultado, convite',
    recognizableTraits: ['mesa de madeira'],
    summary: 'Confeitaria autoral em Sao Paulo',
    ...overrides,
  };
}

describe('ProfileInsightService', () => {
  let prisma: {
    profileInsight: {
      findUnique: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      upsert: ReturnType<typeof vi.fn>;
    };
  };
  let preview: { fetchPreview: ReturnType<typeof vi.fn>; fetchPageText: ReturnType<typeof vi.fn> };

  const build = (appEnv = env()) =>
    new ProfileInsightService(prisma as unknown as PrismaService, preview as unknown as PreviewService, appEnv);

  beforeEach(() => {
    parse.mockReset();
    prisma = {
      profileInsight: {
        findUnique: vi.fn(async () => null),
        findFirst: vi.fn(async () => null),
        upsert: vi.fn(async ({ create }: { create?: Record<string, unknown> }) => ({
          id: 'insight-1',
          userId: USER,
          ...create,
        })) as unknown as ReturnType<typeof vi.fn>,
      },
    };
    preview = { fetchPreview: vi.fn(async () => null), fetchPageText: vi.fn(async () => null) };
  });

  describe('isScrapeBlocked', () => {
    it('blocks platforms that forbid automated collection', () => {
      expect(isScrapeBlocked('https://www.instagram.com/alguem')).toBe(true);
      expect(isScrapeBlocked('https://br.linkedin.com/in/alguem')).toBe(true);
      expect(isScrapeBlocked('https://x.com/alguem')).toBe(true);
      expect(isScrapeBlocked('https://tiktok.com/@alguem')).toBe(true);
    });

    it('allows a plain website', () => {
      expect(isScrapeBlocked('https://minhaloja.com.br')).toBe(false);
    });
  });

  describe('collect', () => {
    it('does not fetch a blocked platform and records what the user must provide', async () => {
      const material = await build().collect({ url: 'https://instagram.com/alguem' });
      expect(preview.fetchPreview).not.toHaveBeenCalled();
      expect(preview.fetchPageText).not.toHaveBeenCalled();
      expect(material.scrapeBlocked).toBe(true);
      expect(material.gaps.join(' ')).toContain('não permite coleta automática');
    });

    it('reuses the preview service for an allowed url', async () => {
      preview.fetchPreview.mockResolvedValueOnce({ title: 'Loja', description: LONG_TEXT, image: null, siteName: null, fetchedAt: '' });
      preview.fetchPageText.mockResolvedValueOnce(LONG_TEXT);
      const material = await build().collect({ url: 'https://minhaloja.com.br' });
      expect(preview.fetchPreview).toHaveBeenCalledWith('https://minhaloja.com.br');
      expect(material.chars).toBeGreaterThan(MIN_MATERIAL_CHARS);
      expect(material.gaps).toEqual([]);
    });

    it('flags material that is too thin for an honest analysis', async () => {
      const material = await build().collect({ content: 'oi' });
      expect(material.gaps.join(' ')).toContain(`mínimo de ${MIN_MATERIAL_CHARS}`);
    });
  });

  describe('analyze', () => {
    it('records insufficient material instead of asking Claude', async () => {
      await build().analyze(USER, { content: 'oi' });
      expect(parse).not.toHaveBeenCalled();
      const data = prisma.profileInsight.upsert.mock.calls[0]?.[0] as { create: { summary: string; niche: null } };
      expect(data.create.summary).toContain('Material insuficiente');
      expect(data.create.niche).toBeNull();
    });

    it('asks Claude once and stores the structured analysis', async () => {
      parse.mockResolvedValueOnce({ stop_reason: 'end_turn', parsed_output: analysis() });
      await build().analyze(USER, { content: LONG_TEXT, platform: 'INSTAGRAM' });
      expect(parse).toHaveBeenCalledOnce();
      const request = parse.mock.calls[0]?.[0] as { model: string; system: string };
      expect(request.model).toBe('claude-opus-5');
      expect(request.system).toContain('É proibido inferir');
      const data = prisma.profileInsight.upsert.mock.calls[0]?.[0] as {
        create: { niche: string; palette: string[]; summary: string };
      };
      expect(data.create.niche).toBe('confeitaria artesanal');
      expect(data.create.palette).toEqual(['#F2E8DC']);
      expect(data.create.summary).toBe('Confeitaria autoral em Sao Paulo');
    });

    it('serves the cached insight for the same material without calling Claude again', async () => {
      prisma.profileInsight.findUnique.mockResolvedValueOnce({ id: 'insight-cached' } as ProfileInsight);
      const result = await build().analyze(USER, { content: LONG_TEXT });
      expect(result.id).toBe('insight-cached');
      expect(parse).not.toHaveBeenCalled();
      expect(prisma.profileInsight.upsert).not.toHaveBeenCalled();
    });

    it('keys the cache by user and material hash', async () => {
      prisma.profileInsight.findUnique.mockResolvedValueOnce({ id: 'insight-cached' } as ProfileInsight);
      await build().analyze(USER, { content: LONG_TEXT });
      const where = prisma.profileInsight.findUnique.mock.calls[0]?.[0] as {
        where: { userId_sourceHash: { userId: string; sourceHash: string } };
      };
      expect(where.where.userId_sourceHash.userId).toBe(USER);
      expect(where.where.userId_sourceHash.sourceHash).toHaveLength(64);
    });

    it('records the refusal instead of inventing an analysis when Claude declines', async () => {
      parse.mockResolvedValueOnce({ stop_reason: 'refusal', stop_details: { category: 'other' } });
      await expect(build().analyze(USER, { content: LONG_TEXT })).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(prisma.profileInsight.upsert).not.toHaveBeenCalled();
    });

    it('fails clearly when Claude is not configured', async () => {
      await expect(build(env({ anthropicApiKey: undefined })).analyze(USER, { content: LONG_TEXT })).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('persists an unusable analysis when Claude says the material is not enough', async () => {
      parse.mockResolvedValueOnce({
        stop_reason: 'end_turn',
        parsed_output: analysis({ hasEnoughMaterial: false, missingContext: ['cole 3 legendas recentes'], niche: '', audience: '', toneOfVoice: '' }),
      });
      await build().analyze(USER, { content: LONG_TEXT });
      const data = prisma.profileInsight.upsert.mock.calls[0]?.[0] as { create: { summary: string } };
      expect(data.create.summary).toContain('cole 3 legendas recentes');
    });
  });

  describe('findForUser', () => {
    it('scopes the lookup by user', async () => {
      await build().findForUser(USER, 'insight-1');
      expect(prisma.profileInsight.findFirst).toHaveBeenCalledWith({ where: { id: 'insight-1', userId: USER } });
    });
  });

  describe('materialHash', () => {
    it('changes when the collected material changes', () => {
      const base = {
        platform: null,
        url: null,
        provided: 'a',
        fetchedTitle: null,
        fetchedDescription: null,
        fetchedText: null,
        scrapeBlocked: false,
        chars: 1,
        gaps: [],
      };
      expect(materialHash(base)).not.toBe(materialHash({ ...base, provided: 'b' }));
      expect(materialHash(base)).toBe(materialHash({ ...base, chars: 99 }));
    });
  });
});
