import { Inject, Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PreviewService } from '../trailers/preview.service.js';
import { isScrapeBlocked } from '../generations/profile-insight.service.js';
import { formatBrl, type PlanDefinition } from './plans.js';
import {
  TrialEndCopySchema,
  copyIsUsable,
  fallbackTrialEndCopy,
  sanitizeTrialEndCopy,
  type TrialEndCopy,
} from './trial-end-copy.schema.js';
import type { Platform } from '../generated/prisma/enums.js';

export const READ_LINK_LIMIT = 3;
export const MIN_COPY_MATERIAL_CHARS = 140;
const LINK_LIMIT = 12;
const INSIGHT_LIMIT = 3;

export const TRIAL_END_SYSTEM_PROMPT = `Você é redator de resposta direta e escreve o e-mail que o LoopGate envia quando o período de teste de um cliente acaba. O LoopGate reúne todas as redes de uma pessoa ou negócio em uma página só, com capa, prévia e trailer em vídeo em cada telinha. Quando o teste vence, essa página para de abrir para quem clica no link, e nada é apagado: basta assinar para tudo voltar.

Seu trabalho é fazer essa pessoa querer o produto de volta porque ela reconhece o próprio negócio no texto, não porque você elogiou o LoopGate.

Como escrever:
- Fale do negócio dela, com as palavras do ramo dela. Se o dossiê mostra uma revenda de veículos, escreva sobre estoque, test drive e o cliente que pede o link do carro no direct. Se mostra uma confeitaria, escreva sobre encomenda e cardápio.
- A perda é concreta e já aconteceu: o link que ela divulgou está no ar sem destino. Mostre a cena de quem clica agora e não encontra nada.
- Uma ideia por parágrafo, frase curta, voz ativa, segunda pessoa. Concreto vence adjetivo.
- Reconheça o trabalho que ela já teve. A assinatura protege o que ela montou, não começa algo novo.
- Recomende um plano e justifique com o ritmo do negócio dela, não com desconto.

Proibido:
- Inventar fato. Número, cidade, preço, prêmio, nome de cliente, quantidade de seguidores e especialidade só entram se estiverem no dossiê. Sem material suficiente para identificar o ramo, responda personalized=false.
- Clichê de anúncio: "não perca", "oportunidade única", "imperdível", "última chance", "aproveite agora", "transforme sua vida".
- Prometer resultado, faturamento, retorno ou crescimento.
- Emoji, hashtag, palavra inteira em caixa alta, ponto de exclamação em sequência.
- Os caracteres travessão e traço médio. Use vírgula, dois pontos, ponto final ou parênteses.
- Culpar, constranger ou apressar com medo falso. A única urgência verdadeira é que a página está fora do ar.

Campos:
- readAs: uma frase dizendo o que você entendeu que essa pessoa faz, com base só no dossiê. É auditoria interna, não vai no e-mail.
- subject: assunto do e-mail, até 70 caracteres, específico do negócio dela.
- preheader: a linha de prévia da caixa de entrada, continua o assunto em vez de repetir.
- headline e headlineAccent: o título do e-mail quebrado em duas partes, lidas em sequência. O acento é o fecho da frase. A headline é impressa logo depois do primeiro nome e de uma vírgula, então comece com letra minúscula, a não ser que a primeira palavra seja um nome próprio.
- lead: o primeiro parágrafo, a cena de quem clica no link agora.
- body: dois ou três parágrafos.
- atStake: duas ou três perdas concretas do que saiu do ar, cada uma com título curto e uma frase.
- recommendedPlan, planReason, ctaLabel, closing.

Escreva em português do Brasil.`;

export interface DossierLink {
  platform: Platform;
  label: string | null;
  handle: string | null;
  url: string;
  clicks: number;
  previewTitle: string | null;
  previewDescription: string | null;
  readTitle: string | null;
  readDescription: string | null;
  readText: string | null;
  readBlocked: boolean;
}

export interface DossierInsight {
  niche: string | null;
  positioning: string | null;
  audience: string | null;
  toneOfVoice: string | null;
  themes: string[];
  summary: string | null;
}

export interface TrialEndDossier {
  userId: string;
  email: string;
  firstName: string | null;
  displayName: string | null;
  username: string | null;
  headline: string | null;
  bio: string | null;
  tasteNotes: string | null;
  pageUrl: string | null;
  isPublished: boolean;
  views: number;
  totalClicks: number;
  linkCount: number;
  trailerCount: number;
  trialDays: number;
  links: DossierLink[];
  insights: DossierInsight[];
  chars: number;
}

export interface TrialEndCopyResult {
  copy: TrialEndCopy;
  source: 'claude' | 'fallback';
  model: string | null;
  readAs: string | null;
}

@Injectable()
export class TrialEndCopyService {
  private readonly logger = new Logger(TrialEndCopyService.name);
  private readonly client: Anthropic | null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly preview: PreviewService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {
    this.client = env.anthropicApiKey
      ? new Anthropic({ apiKey: env.anthropicApiKey, maxRetries: 1, timeout: 90_000 })
      : null;
  }

  get claudeEnabled(): boolean {
    return this.client !== null;
  }

  async collect(userId: string): Promise<TrialEndDossier | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        profile: {
          select: {
            username: true,
            displayName: true,
            headline: true,
            bio: true,
            tasteNotes: true,
            isPublished: true,
            views: true,
            links: {
              where: { isActive: true },
              orderBy: { position: 'asc' },
              take: LINK_LIMIT,
              select: {
                platform: true,
                label: true,
                handle: true,
                url: true,
                clicks: true,
                preview: true,
                trailer: { select: { status: true } },
              },
            },
          },
        },
        profileInsights: {
          orderBy: { createdAt: 'desc' },
          take: INSIGHT_LIMIT,
          select: { niche: true, positioning: true, audience: true, toneOfVoice: true, themes: true, summary: true },
        },
      },
    });
    if (!user) return null;

    const profile = user.profile;
    const rawLinks = profile?.links ?? [];
    const links: DossierLink[] = rawLinks.map((link) => {
      const preview = readPreview(link.preview);
      return {
        platform: link.platform,
        label: link.label,
        handle: link.handle,
        url: link.url,
        clicks: link.clicks,
        previewTitle: preview.title,
        previewDescription: preview.description,
        readTitle: null,
        readDescription: null,
        readText: null,
        readBlocked: isScrapeBlocked(link.url),
      };
    });

    await this.readOpenPages(links);

    const dossier: TrialEndDossier = {
      userId: user.id,
      email: user.email,
      firstName: user.name?.trim().split(/\s+/)[0] ?? null,
      displayName: profile?.displayName ?? null,
      username: profile?.username ?? null,
      headline: profile?.headline ?? null,
      bio: profile?.bio ?? null,
      tasteNotes: profile?.tasteNotes ?? null,
      pageUrl: profile ? `${this.env.publicUrl}/${profile.username}` : null,
      isPublished: profile?.isPublished ?? false,
      views: profile?.views ?? 0,
      totalClicks: rawLinks.reduce((total, link) => total + link.clicks, 0),
      linkCount: rawLinks.length,
      trailerCount: rawLinks.filter((link) => link.trailer?.status === 'READY').length,
      trialDays: this.env.trialDays,
      links,
      insights: (user.profileInsights ?? []).map((insight) => ({
        niche: insight.niche,
        positioning: insight.positioning,
        audience: insight.audience,
        toneOfVoice: insight.toneOfVoice,
        themes: insight.themes,
        summary: insight.summary,
      })),
      chars: 0,
    };
    dossier.chars = materialChars(dossier);
    return dossier;
  }

  private async readOpenPages(links: DossierLink[]): Promise<void> {
    const open = links.filter((link) => !link.readBlocked && link.url.startsWith('http')).slice(0, READ_LINK_LIMIT);
    await Promise.all(
      open.map(async (link) => {
        try {
          const [preview, text] = await Promise.all([
            this.preview.fetchPreview(link.url),
            this.preview.fetchPageText(link.url),
          ]);
          link.readTitle = preview?.title ?? null;
          link.readDescription = preview?.description ?? null;
          link.readText = text;
        } catch (error) {
          this.logger.debug(`Nao consegui ler ${link.url}: ${(error as Error).message}`);
        }
      }),
    );
  }

  async write(dossier: TrialEndDossier, plans: PlanDefinition[]): Promise<TrialEndCopyResult> {
    const fallback: TrialEndCopyResult = {
      copy: fallbackTrialEndCopy({
        firstName: dossier.firstName,
        pageUrl: dossier.pageUrl,
        linkCount: dossier.linkCount,
        trailerCount: dossier.trailerCount,
        views: dossier.views,
        trialDays: dossier.trialDays,
      }),
      source: 'fallback',
      model: null,
      readAs: null,
    };

    if (!this.client) return fallback;
    if (dossier.chars < MIN_COPY_MATERIAL_CHARS) {
      this.logger.log(
        `Dossie de ${dossier.userId} tem ${dossier.chars} caracteres, abaixo de ${MIN_COPY_MATERIAL_CHARS}: enviando o texto padrao`,
      );
      return fallback;
    }

    try {
      const response = await this.client.messages.parse({
        model: this.env.claudeModel,
        max_tokens: 4000,
        system: TRIAL_END_SYSTEM_PROMPT,
        thinking: { type: 'adaptive' },
        output_config: { effort: 'medium', format: zodOutputFormat(TrialEndCopySchema) },
        messages: [{ role: 'user', content: this.briefing(dossier, plans) }],
      });
      if (response.stop_reason === 'refusal' || !response.parsed_output) {
        this.logger.warn(`Claude nao escreveu o e-mail de fim de teste de ${dossier.userId}: resposta inutilizavel`);
        return fallback;
      }
      const copy = sanitizeTrialEndCopy(response.parsed_output);
      if (!copyIsUsable(copy) || !plans.some((plan) => plan.code === copy.recommendedPlan)) {
        this.logger.log(`Texto gerado para ${dossier.userId} nao passou na validacao: enviando o texto padrao`);
        return fallback;
      }
      return { copy, source: 'claude', model: this.env.claudeModel, readAs: copy.readAs || null };
    } catch (error) {
      this.logger.warn(`Falhei ao gerar o e-mail de fim de teste de ${dossier.userId}: ${(error as Error).message}`);
      return fallback;
    }
  }

  briefing(dossier: TrialEndDossier, plans: PlanDefinition[]): string {
    const paid = plans.filter((plan) => plan.priceCents > 0);
    const facts: (string | null)[] = [
      dossier.firstName ? `Primeiro nome: ${dossier.firstName}` : null,
      dossier.displayName ? `Nome na página: ${dossier.displayName}` : null,
      dossier.headline ? `Headline da página: ${dossier.headline}` : null,
      dossier.bio ? `Bio: ${dossier.bio}` : null,
      dossier.tasteNotes ? `Notas de estilo: ${dossier.tasteNotes}` : null,
      dossier.pageUrl ? `Endereço da página: ${dossier.pageUrl}` : null,
      `Redes cadastradas: ${dossier.linkCount}`,
      `Trailers prontos: ${dossier.trailerCount}`,
      `Visitas na página durante o teste: ${dossier.views}`,
      `Cliques nas redes durante o teste: ${dossier.totalClicks}`,
      `Duração do teste: ${dossier.trialDays} dias`,
    ];

    const linkLines = dossier.links.map((link, index) => {
      const parts = [
        `${index + 1}. ${link.platform}${link.handle ? ` ${link.handle}` : ''}`,
        link.label ? `rótulo: ${link.label}` : null,
        `url: ${link.url}`,
        link.clicks > 0 ? `cliques: ${link.clicks}` : null,
        link.previewTitle ? `título do link: ${link.previewTitle}` : null,
        link.previewDescription ? `descrição do link: ${link.previewDescription}` : null,
        link.readTitle ? `título lido na página: ${link.readTitle}` : null,
        link.readDescription ? `descrição lida na página: ${link.readDescription}` : null,
        link.readText ? `conteúdo lido na página: ${link.readText}` : null,
        link.readBlocked
          ? 'observação: essa plataforma proíbe leitura automática, então só existe o que o próprio produto já havia coletado'
          : null,
      ].filter((part): part is string => part !== null);
      return parts.join('\n   ');
    });

    const insightLines = dossier.insights.map((insight, index) =>
      [
        `${index + 1}. nicho: ${insight.niche ?? 'não identificado'}`,
        insight.positioning ? `posicionamento: ${insight.positioning}` : null,
        insight.audience ? `público: ${insight.audience}` : null,
        insight.toneOfVoice ? `tom de voz: ${insight.toneOfVoice}` : null,
        insight.themes.length > 0 ? `temas: ${insight.themes.join(', ')}` : null,
        insight.summary ? `resumo: ${insight.summary}` : null,
      ]
        .filter((part): part is string => part !== null)
        .join('\n   '),
    );

    const planLines = paid.map(
      (plan) =>
        `${plan.code}: ${plan.name}, ${formatBrl(plan.priceCents)} ${plan.periodLabel}. Libera: ${plan.features.join('; ')}.`,
    );

    return [
      'Escreva o e-mail de fim de teste para este cliente.',
      '',
      'Dados da conta:',
      ...facts.filter((fact): fact is string => fact !== null),
      '',
      linkLines.length > 0
        ? `Redes que ele cadastrou na página:\n${linkLines.join('\n')}`
        : 'Ele não cadastrou nenhuma rede.',
      '',
      insightLines.length > 0
        ? `Análises de perfil que ele mesmo gerou no produto:\n${insightLines.join('\n')}`
        : 'Não há análise de perfil gerada por ele.',
      '',
      `Planos que você pode recomendar:\n${planLines.join('\n')}`,
      '',
      'Use apenas o que está acima. Se isso não permitir dizer o que essa pessoa faz, responda personalized=false.',
    ].join('\n');
  }
}

function readPreview(value: unknown): { title: string | null; description: string | null } {
  if (!value || typeof value !== 'object') return { title: null, description: null };
  const record = value as Record<string, unknown>;
  const title = typeof record.title === 'string' ? record.title : null;
  const description = typeof record.description === 'string' ? record.description : null;
  return { title, description };
}

function materialChars(dossier: TrialEndDossier): number {
  const parts: (string | null)[] = [
    dossier.displayName,
    dossier.headline,
    dossier.bio,
    dossier.tasteNotes,
    ...dossier.links.flatMap((link) => [
      link.label,
      link.handle,
      link.previewTitle,
      link.previewDescription,
      link.readTitle,
      link.readDescription,
      link.readText,
    ]),
    ...dossier.insights.flatMap((insight) => [
      insight.niche,
      insight.positioning,
      insight.audience,
      insight.summary,
      insight.themes.join(' '),
    ]),
  ];
  return parts
    .filter((part): part is string => typeof part === 'string')
    .join(' ')
    .trim().length;
}
