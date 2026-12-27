import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TrialEndMailService } from './trial-end-mail.service.js';
import { fallbackTrialEndCopy, sanitizeTrialEndCopy, clean, copyIsUsable, type TrialEndCopy } from './trial-end-copy.schema.js';
import { planCatalog } from './plans.js';
import type { AppEnv } from '../config/env.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { MailService } from '../mail/mail.service.js';
import type { BillingService } from './billing.service.js';
import type { TrialEndCopyService, TrialEndDossier } from './trial-end-copy.service.js';

const PLANS = planCatalog({ trialDays: 7, referralRewardCents: 2000 });

function dossier(overrides: Partial<TrialEndDossier> = {}): TrialEndDossier {
  return {
    userId: 'user-1',
    email: 'ana@example.com',
    firstName: 'Ana',
    displayName: 'Garagem Ana',
    username: 'garagemana',
    headline: 'Seminovos revisados em Sorocaba',
    bio: null,
    tasteNotes: null,
    pageUrl: 'https://loopgate.com.br/garagemana',
    isPublished: true,
    views: 42,
    totalClicks: 18,
    linkCount: 4,
    trailerCount: 2,
    trialDays: 7,
    links: [],
    insights: [],
    chars: 400,
    ...overrides,
  };
}

function personalizedCopy(): TrialEndCopy {
  return sanitizeTrialEndCopy({
    personalized: true,
    readAs: 'Revenda de seminovos em Sorocaba',
    subject: 'O link da sua garagem parou de abrir',
    preheader: 'Quem pede a ficha do carro no direct cai numa página vazia desde hoje.',
    headline: 'Seu estoque saiu do ar',
    headlineAccent: 'e o link continua circulando.',
    lead: 'Quem recebeu o endereço da Garagem Ana e clicou hoje não encontrou o estoque, encontrou uma página vazia.',
    body: ['Você reuniu quatro canais em um endereço só.', 'Reativar leva um minuto e o endereço é o mesmo.'],
    atStake: [
      { title: 'Quatro canais fora do ar', text: 'O endereço abre vazio para quem clicar.' },
      { title: 'Dois trailers parados', text: 'Os vídeos em loop deixam de rodar nas telinhas.' },
    ],
    recommendedPlan: 'ANNUAL',
    planReason: 'Estoque muda toda semana, e no anual você não volta a pensar nisso.',
    ctaLabel: 'Reativar minha página',
    closing: 'Tudo continua guardado até você reativar.',
  });
}

describe('disparo do e-mail de fim de teste', () => {
  let prisma: { subscription: Record<string, ReturnType<typeof vi.fn>> };
  let mail: { send: ReturnType<typeof vi.fn> };
  let copy: { collect: ReturnType<typeof vi.fn>; write: ReturnType<typeof vi.fn> };
  let service: TrialEndMailService;

  beforeEach(() => {
    prisma = {
      subscription: {
        findMany: vi.fn(async (_args: Record<string, unknown>) => [{ id: 'sub-1', userId: 'user-1' }]),
        updateMany: vi.fn(async (_args: Record<string, unknown>) => ({ count: 1 })),
        update: vi.fn(async (_args: Record<string, unknown>) => ({})),
      },
    };
    mail = { send: vi.fn(async () => true) };
    copy = {
      collect: vi.fn(async () => dossier()),
      write: vi.fn(async () => ({ copy: personalizedCopy(), source: 'claude', model: 'claude-opus-5', readAs: 'revenda' })),
    };
    service = new TrialEndMailService(
      { publicUrl: 'https://loopgate.com.br', trialDays: 7 } as unknown as AppEnv,
      prisma as unknown as PrismaService,
      mail as unknown as MailService,
      { plans: PLANS } as unknown as BillingService,
      copy as unknown as TrialEndCopyService,
    );
  });

  it('procura so quem terminou o teste e ainda nao recebeu o aviso', async () => {
    await service.run();

    expect(prisma.subscription.findMany.mock.calls[0][0]).toMatchObject({
      where: {
        plan: 'FREE_TRIAL',
        status: { in: ['EXPIRED', 'CANCELED'] },
        trialEndMailedAt: null,
        user: { deletedAt: null },
      },
    });
  });

  it('marca a assinatura antes de enviar, entao duas replicas nao mandam o mesmo e-mail', async () => {
    await service.run();

    expect(prisma.subscription.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 'sub-1', trialEndMailedAt: null },
    });
    expect(prisma.subscription.updateMany.mock.invocationCallOrder[0]!).toBeLessThan(
      mail.send.mock.invocationCallOrder[0]!,
    );
  });

  it('nao envia quando outra replica ja tinha marcado a assinatura', async () => {
    prisma.subscription.updateMany.mockResolvedValue({ count: 0 });

    const report = await service.run();

    expect(mail.send).not.toHaveBeenCalled();
    expect(report).toMatchObject({ claimed: 0, sent: 0, skipped: 1 });
  });

  it('leva o leitor direto ao checkout do plano recomendado', async () => {
    await service.run();

    const sent = mail.send.mock.calls[0][0] as { subject: string; html: string; text: string };
    expect(sent.subject).toBe('O link da sua garagem parou de abrir');
    expect(sent.text).toContain('https://loopgate.com.br/app/assinatura?plano=ANNUAL');
    expect(sent.html).toContain('https://loopgate.com.br/app/assinatura?plano=ANNUAL');
  });

  it('o e-mail lista o plano recomendado e tambem o outro', async () => {
    await service.run();

    const sent = mail.send.mock.calls[0][0] as { html: string; text: string };
    expect(sent.text).toContain('Anual');
    expect(sent.text).toContain('Mensal');
    expect(sent.html).toContain('Reativar minha página');
  });

  it('libera a assinatura quando a entrega falha, para tentar de novo no proximo ciclo', async () => {
    mail.send.mockResolvedValue(false);

    const report = await service.run();

    expect(prisma.subscription.update.mock.calls[0][0]).toMatchObject({
      where: { id: 'sub-1' },
      data: { trialEndMailedAt: null },
    });
    expect(report).toMatchObject({ failed: 1, sent: 0 });
  });

  it('conta separadamente o que a IA personalizou', async () => {
    const report = await service.run();

    expect(report).toMatchObject({ sent: 1, personalized: 1, failed: 0 });
  });

  it('envia o texto padrao quando a IA nao foi usada', async () => {
    copy.write.mockResolvedValue({
      copy: fallbackTrialEndCopy({
        firstName: 'Ana',
        pageUrl: 'https://loopgate.com.br/garagemana',
        linkCount: 4,
        trailerCount: 2,
        views: 42,
        trialDays: 7,
      }),
      source: 'fallback',
      model: null,
      readAs: null,
    });

    const report = await service.run();

    expect(report).toMatchObject({ sent: 1, personalized: 0 });
    expect(mail.send).toHaveBeenCalledTimes(1);
  });

  it('ignora a conta que nao tem mais perfil nem e-mail', async () => {
    copy.collect.mockResolvedValue(null);

    const report = await service.run();

    expect(mail.send).not.toHaveBeenCalled();
    expect(report).toMatchObject({ skipped: 1, sent: 0 });
    expect(prisma.subscription.update).toHaveBeenCalled();
  });
});

describe('higiene do texto gerado', () => {
  it('troca travessao e traco medio por virgula', () => {
    const dirty = `Seu estoque ${String.fromCharCode(0x2014)} o que resta dele ${String.fromCharCode(0x2013)} saiu do ar`;
    expect(clean(dirty, 200)).toBe('Seu estoque, o que resta dele, saiu do ar');
  });

  it('remove emoji', () => {
    expect(clean('Volte para o ar 🚀 hoje', 200)).toBe('Volte para o ar hoje');
  });

  it('corta no limite sem partir palavra', () => {
    expect(clean('Reative a página da sua garagem agora mesmo', 20)).toBe('Reative a página da');
  });

  it('recusa texto curto demais para ser usado como personalizado', () => {
    const copy = sanitizeTrialEndCopy({ ...personalizedCopy(), lead: 'Oi', body: [] });
    expect(copyIsUsable(copy)).toBe(false);
  });

  it('aceita o texto completo', () => {
    expect(copyIsUsable(personalizedCopy())).toBe(true);
  });

  it('o texto padrao nunca passa como personalizado', () => {
    const copy = fallbackTrialEndCopy({
      firstName: null,
      pageUrl: null,
      linkCount: 0,
      trailerCount: 0,
      views: 0,
      trialDays: 7,
    });
    expect(copyIsUsable(copy)).toBe(false);
  });
});
