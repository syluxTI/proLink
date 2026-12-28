import { Inject, Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { APP_ENV } from '../../config/config.module.js';
import type { AppEnv } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { countChars, findForbiddenTerm, sanitizeLine } from '../../ads-assets/ads-copy.rules.js';
import type { AdChannel, AdObjective } from '../../generated/prisma/enums.js';
import { LaunchPreconditionError, fallbackAdCopy } from './launch.plan.js';

export const AD_COPY_MAX_CHARS = 150;
export const AD_COPY_MAX_ATTEMPTS = 2;
export const AD_COPY_MISSING_MESSAGE =
  'A campanha não tem texto de anúncio e não autorizou a LoopGate IA a escrever um.';

export const AD_COPY_SYSTEM_PROMPT = `Você escreve o texto principal de um anúncio em vídeo para Instagram e Facebook. O anúncio leva à página pública de um criador ou pequeno negócio no LoopGate, onde todas as redes dele aparecem em uma tela só.

Responda SEMPRE com uma única linha de texto: o texto do anúncio, pronto para publicar, sem aspas, sem título, sem explicação, sem markdown.

Regras:
- No máximo ${AD_COPY_MAX_CHARS} caracteres, espaços e pontuação incluídos. Prefira uma frase curta a uma frase que estoure o limite.
- Escreva no idioma pedido no briefing.
- Fale do negócio dessa pessoa com as palavras do ramo dela, usando só os fatos do briefing. Não invente preço, prêmio, número, depoimento ou especialidade.
- Convide a conhecer a página. O botão do anúncio já diz "Saiba mais", então não repita isso.
- Proibido prometer resultado, retorno, ganho ou cura. Nada de "garantido", "100%", "melhor do mundo", "número 1", "grátis para sempre".
- Proibido superlativo não comprovável, comparação com concorrente, palavra inteira em caixa alta, pontuação repetida, emoji, hashtag e telefone.
- Proibido os caracteres travessão e traço médio. Use vírgula, dois pontos, ponto final ou parênteses.`;

export interface CopyProfileLink {
  platform: string;
  label: string | null;
  handle: string | null;
}

export interface CopyProfile {
  username: string;
  displayName: string;
  headline: string | null;
  bio: string | null;
  tasteNotes: string | null;
  links: CopyProfileLink[];
}

export interface CopyBriefing {
  id: string;
  language: string | null;
  city: string | null;
  region: string | null;
  adCopy: string | null;
  aiCopyAllowed: boolean;
  aiAdCopy: string | null;
  user: { profile: CopyProfile | null };
}

export interface CopyChannel {
  channel: AdChannel;
  objective: AdObjective;
}

export type CopySource = 'written' | 'stored' | 'claude' | 'fallback';

export interface CopyOutcome {
  text: string;
  source: CopySource;
}

const OBJECTIVE_HINT: Record<AdObjective, string> = {
  TRAFFIC: 'levar pessoas a abrir a página',
  REACH: 'apresentar a marca ao maior número de pessoas',
  VIEWS: 'fazer as pessoas assistirem ao vídeo até o fim',
};

export function validAdCopy(raw: string): string | null {
  const firstLine = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstLine) return null;
  const text = sanitizeLine(firstLine.replace(/^["'«»“”„‟‘’]+|["'«»“”„‟‘’]+$/g, ''));
  if (!text) return null;
  if (/[\u2014\u2013]/u.test(text)) return null;
  if (findForbiddenTerm(text)) return null;
  if (countChars(text) > AD_COPY_MAX_CHARS) return null;
  return text;
}

@Injectable()
export class CampaignCopyService {
  private readonly logger = new Logger(CampaignCopyService.name);
  private client: Anthropic | null;
  private warnedMissingKey = false;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {
    this.client = env.anthropicApiKey ? new Anthropic({ apiKey: env.anthropicApiKey, maxRetries: 2, timeout: 60_000 }) : null;
  }

  get claudeEnabled(): boolean {
    return this.client !== null;
  }

  async ensure(campaign: CopyBriefing, channel: CopyChannel): Promise<string> {
    return (await this.resolve(campaign, channel)).text;
  }

  async resolve(campaign: CopyBriefing, channel: CopyChannel): Promise<CopyOutcome> {
    const written = campaign.adCopy?.trim() ?? '';
    if (written.length > 0) return { text: written, source: 'written' };
    if (!campaign.aiCopyAllowed) throw new LaunchPreconditionError(AD_COPY_MISSING_MESSAGE);

    const stored = campaign.aiAdCopy?.trim() ?? '';
    if (stored.length > 0) return { text: stored, source: 'stored' };

    const language = campaign.language?.trim() || 'pt';
    const generated = await this.write(campaign, channel, language);
    const text = generated ?? fallbackAdCopy(language);
    await this.prisma.campaign.update({
      where: { id: campaign.id },
      data: { aiAdCopy: text, aiAdCopyModel: generated ? this.env.claudeModel : null, aiAdCopyAt: new Date() },
    });
    this.logger.log(
      generated
        ? `Campanha ${campaign.id}: texto do anúncio escrito pelo modelo ${this.env.claudeModel}`
        : `Campanha ${campaign.id}: texto do anúncio saiu do fallback por idioma (${language})`,
    );
    return { text, source: generated ? 'claude' : 'fallback' };
  }

  private async write(campaign: CopyBriefing, channel: CopyChannel, language: string): Promise<string | null> {
    if (!this.client) {
      if (!this.warnedMissingKey) {
        this.logger.warn('ANTHROPIC_API_KEY ausente: o texto do anúncio sai do fallback por idioma');
        this.warnedMissingKey = true;
      }
      return null;
    }
    const messages: Anthropic.MessageParam[] = [{ role: 'user', content: this.briefing(campaign, channel, language) }];
    for (let attempt = 0; attempt < AD_COPY_MAX_ATTEMPTS; attempt += 1) {
      let answer: string;
      try {
        answer = await this.ask(this.client, messages);
      } catch (error) {
        this.logger.warn(`Claude não escreveu o texto da campanha ${campaign.id}: ${(error as Error).message}`);
        return null;
      }
      const text = validAdCopy(answer);
      if (text) return text;
      messages.push({ role: 'assistant', content: answer });
      messages.push({
        role: 'user',
        content: `A resposta anterior não passou na validação: precisa ser uma única linha com no máximo ${AD_COPY_MAX_CHARS} caracteres, sem termo proibido, sem emoji, sem travessão e sem palavra em caixa alta. Responda de novo só com o texto do anúncio.`,
      });
    }
    this.logger.warn(`Claude não entregou um texto válido para a campanha ${campaign.id} em ${AD_COPY_MAX_ATTEMPTS} tentativas`);
    return null;
  }

  private async ask(client: Anthropic, messages: Anthropic.MessageParam[]): Promise<string> {
    const response = await client.messages.create({
      model: this.env.claudeModel,
      max_tokens: 300,
      system: AD_COPY_SYSTEM_PROMPT,
      messages,
    });
    if (response.stop_reason === 'refusal') {
      throw new Error(`o modelo recusou escrever o texto (${response.stop_details?.category ?? 'motivo não informado'})`);
    }
    const parts: string[] = [];
    for (const block of response.content) {
      if (block.type === 'text') parts.push(block.text);
    }
    const text = parts.join('\n').trim();
    if (!text) throw new Error('o modelo respondeu sem nenhum texto');
    return text;
  }

  private briefing(campaign: CopyBriefing, channel: CopyChannel, language: string): string {
    const profile = campaign.user.profile;
    const links = (profile?.links ?? [])
      .map((link) => [link.platform, link.handle ?? link.label ?? ''].filter(Boolean).join(' '))
      .filter((entry) => entry.length > 0);
    const facts = [
      profile ? `Nome de exibição: ${profile.displayName}` : null,
      profile?.headline ? `Headline do perfil: ${profile.headline}` : null,
      profile?.bio ? `Bio: ${profile.bio}` : null,
      profile?.tasteNotes ? `Notas de gosto e estilo: ${profile.tasteNotes}` : null,
      links.length > 0 ? `Redes na página: ${links.join('; ')}` : null,
      campaign.city ? `Cidade: ${campaign.city}` : null,
      campaign.region ? `Região: ${campaign.region}` : null,
      `Canal: ${channel.channel === 'FACEBOOK' ? 'Facebook' : 'Instagram'}`,
      `Objetivo da campanha: ${OBJECTIVE_HINT[channel.objective]}`,
      `Idioma do texto: ${language}`,
    ].filter((fact): fact is string => fact !== null);
    return ['Escreva o texto do anúncio com base neste briefing.', ...facts, 'Responda só com o texto do anúncio.'].join('\n');
  }
}
