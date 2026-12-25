import { BadRequestException, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import {
  ADS_COPY_COUNTS,
  ADS_COPY_LIMITS,
  countChars,
  extractJsonObject,
  fallbackBusinessName,
  fallbackDescriptions,
  fallbackHeadlines,
  fallbackLongHeadlines,
  findForbiddenTerm,
  fitsLimit,
  fold,
  normalizeProfile,
  readStrings,
  sanitizeLine,
  truncateAtWord,
  type NormalizedProfile,
} from './ads-copy.rules.js';
import type { AdsCopyAssets, AdsCopyContext, AdsCopyResult, AdsCopySource } from './ads-copy.types.js';

export const ADS_COPY_SYSTEM_PROMPT = `Você escreve os textos de campanhas Performance Max do Google Ads para a página pública de um criador ou pequeno negócio.
Responda SEMPRE com um único objeto JSON, sem cercas de markdown, sem comentários e sem nenhum texto antes ou depois.
Formato exato:
{"headlines":["..."],"longHeadlines":["..."],"descriptions":["..."],"businessName":"..."}
Limites de caracteres contados pelo Google, que fazem a API recusar o ativo inteiro se forem estourados:
- headlines: exatamente ${ADS_COPY_COUNTS.headlines} itens, cada um com no máximo ${ADS_COPY_LIMITS.headline} caracteres.
- longHeadlines: exatamente ${ADS_COPY_COUNTS.longHeadlines} itens, cada um com no máximo ${ADS_COPY_LIMITS.longHeadline} caracteres.
- descriptions: exatamente ${ADS_COPY_COUNTS.descriptions} itens; o PRIMEIRO com no máximo ${ADS_COPY_LIMITS.firstDescription} caracteres e os outros dois com no máximo ${ADS_COPY_LIMITS.description} caracteres.
- businessName: 1 texto com no máximo ${ADS_COPY_LIMITS.businessName} caracteres.
Conte os caracteres de cada item antes de responder, espaços e pontuação incluídos. Prefira um texto mais curto a um texto que estoure o limite.
Políticas do Google que você precisa respeitar:
- Proibido prometer resultado, retorno, ganho ou cura. Nada de "garantido", "100%", "melhor do mundo", "número 1", "grátis para sempre", "ganhe dinheiro fácil".
- Proibido superlativo não comprovável e comparação com concorrente.
- Proibido CAIXA ALTA em palavra inteira, pontuação repetida, emoji, hashtag e telefone.
- Use apenas os fatos informados sobre o perfil. Não invente preço, prêmio, número, depoimento ou especialidade.
- Nada de pedir dado sensível nem falar em nome de marca que não seja a do próprio perfil.
Escreva textos concretos, específicos do perfil, variados entre si e sem repetir a mesma frase.`;

type BucketKey = 'headlines' | 'longHeadlines' | 'descriptions';

interface Bucket {
  key: BucketKey;
  label: string;
  limits: number[];
  items: string[];
}

function createBuckets(): Record<BucketKey, Bucket> {
  return {
    headlines: {
      key: 'headlines',
      label: 'headline',
      limits: Array.from({ length: ADS_COPY_COUNTS.headlines }, () => ADS_COPY_LIMITS.headline),
      items: [],
    },
    longHeadlines: {
      key: 'longHeadlines',
      label: 'longHeadline',
      limits: Array.from({ length: ADS_COPY_COUNTS.longHeadlines }, () => ADS_COPY_LIMITS.longHeadline),
      items: [],
    },
    descriptions: {
      key: 'descriptions',
      label: 'description',
      limits: [ADS_COPY_LIMITS.firstDescription, ADS_COPY_LIMITS.description, ADS_COPY_LIMITS.description],
      items: [],
    },
  };
}

function uniformLimits(bucket: Bucket): boolean {
  return bucket.limits.every((limit) => limit === bucket.limits[0]);
}

function limitsDesc(bucket: Bucket): number[] {
  return [...bucket.limits].sort((a, b) => b - a);
}

function remainingLimits(bucket: Bucket): number[] {
  return limitsDesc(bucket).slice(bucket.items.length);
}

function canAccept(bucket: Bucket, text: string): boolean {
  const lengths = [...bucket.items, text].map((item) => countChars(item)).sort((a, b) => b - a);
  const limits = limitsDesc(bucket);
  if (lengths.length > limits.length) return false;
  return lengths.every((length, index) => length > 0 && length <= limits[index]!);
}

function isComplete(bucket: Bucket): boolean {
  return bucket.items.length === bucket.limits.length;
}

function arrange(bucket: Bucket): string[] {
  if (uniformLimits(bucket)) return [...bucket.items];
  const positions = bucket.limits
    .map((limit, index) => ({ limit, index }))
    .sort((a, b) => b.limit - a.limit || a.index - b.index);
  const items = [...bucket.items].sort((a, b) => countChars(b) - countChars(a));
  const out = bucket.limits.map(() => '');
  positions.forEach((position, order) => {
    out[position.index] = items[order] ?? '';
  });
  return out.filter((item) => item.length > 0);
}

@Injectable()
export class AdsCopyService {
  private readonly logger = new Logger(AdsCopyService.name);
  private readonly client: Anthropic | null;

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {
    this.client = env.anthropicApiKey
      ? new Anthropic({ apiKey: env.anthropicApiKey, maxRetries: 2, timeout: 60_000 })
      : null;
  }

  get claudeEnabled(): boolean {
    return this.client !== null;
  }

  async generate(context: AdsCopyContext): Promise<AdsCopyResult> {
    const profile = normalizeProfile(context);
    if (!profile.displayName) {
      throw new BadRequestException('O perfil precisa de um nome de exibição para gerar os textos da campanha.');
    }
    const buckets = createBuckets();
    const rejected: string[] = [];
    let businessName = '';
    let rounds = 0;
    let usedClaude = false;

    if (this.client) {
      const conversation: { role: 'user' | 'assistant'; content: string }[] = [
        { role: 'user', content: this.briefing(profile) },
      ];
      for (let attempt = 0; attempt < 2; attempt += 1) {
        let answer: string;
        try {
          answer = await this.ask(this.client, conversation);
        } catch (error) {
          this.logger.warn(
            `Claude não entregou textos utilizáveis para ${profile.displayName}: ${(error as Error).message}`,
          );
          break;
        }
        rounds += 1;
        usedClaude = true;
        const parsed = extractJsonObject(answer);
        if (!parsed) {
          rejected.push('a resposta do modelo não continha um JSON legível');
        } else {
          for (const bucket of Object.values(buckets)) {
            this.absorb(bucket, readStrings(parsed[bucket.key]), rejected);
          }
          if (!businessName) {
            businessName = this.pickBusinessName(readStrings(parsed.businessName), rejected);
          }
        }
        const problems = this.problems(buckets, businessName);
        if (problems.length === 0 || attempt === 1) break;
        conversation.push({ role: 'assistant', content: answer });
        conversation.push({ role: 'user', content: this.correction(problems, rejected) });
      }
    } else {
      this.logger.warn('ANTHROPIC_API_KEY ausente: os textos da Performance Max saem do fallback determinístico');
    }

    const filledByRule = {
      headlines: this.fill(buckets.headlines, fallbackHeadlines(profile)),
      longHeadlines: this.fill(buckets.longHeadlines, fallbackLongHeadlines(profile)),
      descriptions: this.fill(buckets.descriptions, fallbackDescriptions(profile)),
      businessName: false,
    };
    if (!businessName) {
      businessName = fallbackBusinessName(profile);
      filledByRule.businessName = businessName.length > 0;
    }

    const assets: AdsCopyAssets = {
      headlines: arrange(buckets.headlines),
      longHeadlines: arrange(buckets.longHeadlines),
      descriptions: arrange(buckets.descriptions),
      businessName,
    };
    this.assertValid(assets, profile);

    const byRule = filledByRule.headlines + filledByRule.longHeadlines + filledByRule.descriptions;
    const source: AdsCopySource = !usedClaude
      ? 'fallback'
      : byRule === 0 && !filledByRule.businessName
        ? 'claude'
        : 'claude+fallback';

    return {
      assets,
      source,
      model: usedClaude ? this.env.claudeModel : null,
      rounds,
      language: profile.language,
      filledByRule,
      rejected,
    };
  }

  private async ask(client: Anthropic, messages: { role: 'user' | 'assistant'; content: string }[]): Promise<string> {
    const response = await client.messages.create({
      model: this.env.claudeModel,
      max_tokens: 2000,
      system: ADS_COPY_SYSTEM_PROMPT,
      messages,
    });
    if (response.stop_reason === 'refusal') {
      throw new Error(
        `o modelo recusou escrever os textos (${response.stop_details?.category ?? 'motivo não informado'})`,
      );
    }
    const parts: string[] = [];
    for (const block of response.content ?? []) {
      if (block.type === 'text') parts.push(block.text);
    }
    const text = parts.join('\n').trim();
    if (!text) throw new Error('o modelo respondeu sem nenhum texto');
    return text;
  }

  private briefing(profile: NormalizedProfile): string {
    const facts = [
      `Nome de exibição: ${profile.displayName}`,
      profile.profileHeadline ? `Headline do perfil: ${profile.profileHeadline}` : null,
      profile.bio ? `Bio: ${profile.bio}` : null,
      profile.tasteNotes ? `Notas de gosto e estilo: ${profile.tasteNotes}` : null,
      profile.socialLinks.length > 0
        ? `Redes sociais: ${profile.socialLinks.map((link) => `${link.platform} ${link.handle}`.trim()).join('; ')}`
        : null,
      profile.publicUrl ? `URL pública da página: ${profile.publicUrl}` : null,
      profile.campaignGoal ? `Objetivo da campanha: ${profile.campaignGoal}` : null,
      profile.city ? `Cidade: ${profile.city}` : null,
      profile.region ? `Região: ${profile.region}` : null,
      `Idioma dos textos: ${profile.language}`,
    ].filter((fact): fact is string => fact !== null);
    return [
      `Escreva os ativos de texto da campanha Performance Max no idioma ${profile.language}.`,
      'Perfil do cliente:',
      ...facts,
      'Responda só com o objeto JSON pedido.',
    ].join('\n');
  }

  private correction(problems: string[], rejected: string[]): string {
    const recent = rejected.slice(-12);
    return [
      'A resposta anterior não passou na nossa validação determinística de caracteres e de política.',
      recent.length > 0 ? `Itens recusados:\n${recent.map((item) => `- ${item}`).join('\n')}` : null,
      `Ainda falta:\n${problems.map((item) => `- ${item}`).join('\n')}`,
      'Responda de novo com o MESMO objeto JSON completo, só com itens dentro dos limites de caracteres e sem termo proibido. Conte os caracteres de cada item antes de responder.',
    ]
      .filter((part): part is string => part !== null)
      .join('\n');
  }

  private problems(buckets: Record<BucketKey, Bucket>, businessName: string): string[] {
    const problems: string[] = [];
    for (const bucket of Object.values(buckets)) {
      const remaining = remainingLimits(bucket);
      if (remaining.length === 0) continue;
      const strictest = Math.min(...remaining);
      const loosest = Math.max(...remaining);
      problems.push(
        strictest === loosest
          ? `${remaining.length} ${bucket.label}(s) com no máximo ${loosest} caracteres`
          : `${remaining.length} ${bucket.label}(s), sendo uma com no máximo ${strictest} caracteres e o resto com no máximo ${loosest}`,
      );
    }
    if (!businessName) {
      problems.push(`businessName com no máximo ${ADS_COPY_LIMITS.businessName} caracteres`);
    }
    return problems;
  }

  private absorb(bucket: Bucket, candidates: string[], rejected: string[]): void {
    for (const candidate of candidates) {
      if (isComplete(bucket)) return;
      const text = sanitizeLine(candidate);
      if (!text) {
        rejected.push(`${bucket.label} vazio depois da limpeza`);
        continue;
      }
      const forbidden = findForbiddenTerm(text);
      if (forbidden) {
        rejected.push(`${bucket.label} "${text}" usa o termo proibido "${forbidden}"`);
        continue;
      }
      if (this.duplicated(bucket, text)) {
        rejected.push(`${bucket.label} "${text}" está repetido`);
        continue;
      }
      if (!canAccept(bucket, text)) {
        const limits = remainingLimits(bucket);
        rejected.push(
          `${bucket.label} "${text}" tem ${countChars(text)} caracteres e ainda falta caber em ${limits.join(' e ')}`,
        );
        continue;
      }
      bucket.items.push(text);
    }
  }

  private duplicated(bucket: Bucket, text: string): boolean {
    const key = fold(text).replace(/[^\p{L}\p{N}]/gu, '');
    return bucket.items.some((item) => fold(item).replace(/[^\p{L}\p{N}]/gu, '') === key);
  }

  private pickBusinessName(candidates: string[], rejected: string[]): string {
    for (const candidate of candidates) {
      const text = sanitizeLine(candidate);
      if (!text) continue;
      const forbidden = findForbiddenTerm(text);
      if (forbidden) {
        rejected.push(`businessName "${text}" usa o termo proibido "${forbidden}"`);
        continue;
      }
      if (!fitsLimit(text, ADS_COPY_LIMITS.businessName)) {
        rejected.push(
          `businessName "${text}" tem ${countChars(text)} caracteres e o limite é ${ADS_COPY_LIMITS.businessName}`,
        );
        continue;
      }
      return text;
    }
    return '';
  }

  private fill(bucket: Bucket, candidates: string[]): number {
    let filled = 0;
    for (const candidate of candidates) {
      if (isComplete(bucket)) break;
      const limits = [...new Set(remainingLimits(bucket))];
      for (const limit of limits) {
        const text = truncateAtWord(candidate, limit);
        if (!text) continue;
        if (findForbiddenTerm(text)) continue;
        if (this.duplicated(bucket, text)) continue;
        if (!canAccept(bucket, text)) continue;
        bucket.items.push(text);
        filled += 1;
        break;
      }
    }
    return filled;
  }

  private assertValid(assets: AdsCopyAssets, profile: NormalizedProfile): void {
    const failures: string[] = [];
    const check = (label: string, items: string[], limits: number[]): void => {
      if (items.length !== limits.length) {
        failures.push(`${label}: ${items.length} de ${limits.length} itens`);
      }
      items.forEach((item, index) => {
        const limit = limits[index] ?? limits[limits.length - 1]!;
        if (!fitsLimit(item, limit)) {
          failures.push(`${label}[${index}] "${item}" tem ${countChars(item)} caracteres e o limite é ${limit}`);
        }
        const forbidden = findForbiddenTerm(item);
        if (forbidden) failures.push(`${label}[${index}] usa o termo proibido "${forbidden}"`);
      });
    };
    check(
      'headlines',
      assets.headlines,
      Array.from({ length: ADS_COPY_COUNTS.headlines }, () => ADS_COPY_LIMITS.headline),
    );
    check(
      'longHeadlines',
      assets.longHeadlines,
      Array.from({ length: ADS_COPY_COUNTS.longHeadlines }, () => ADS_COPY_LIMITS.longHeadline),
    );
    check('descriptions', assets.descriptions, [
      ADS_COPY_LIMITS.firstDescription,
      ADS_COPY_LIMITS.description,
      ADS_COPY_LIMITS.description,
    ]);
    if (!fitsLimit(assets.businessName, ADS_COPY_LIMITS.businessName)) {
      failures.push(
        `businessName "${assets.businessName}" não cabe em ${ADS_COPY_LIMITS.businessName} caracteres sem cortar palavra`,
      );
    } else if (findForbiddenTerm(assets.businessName)) {
      failures.push('businessName usa um termo proibido');
    }
    if (failures.length === 0) return;
    throw new ServiceUnavailableException(
      `Não foi possível montar os textos da Performance Max para "${profile.displayName}" dentro dos limites do Google: ${failures.join('; ')}.`,
    );
  }
}
