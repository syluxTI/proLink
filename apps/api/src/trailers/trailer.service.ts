import { Inject, Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import type { Platform } from '../generated/prisma/enums.js';
import { PLATFORMS } from '../links/platforms.js';
import type { LinkPreview } from './preview.service.js';
import {
  DEFAULT_TRAILER_DURATION_TARGET,
  HYPE_MIN_SCENE_MS,
  STANDARD_MIN_SCENE_MS,
  TrailerScriptSchema,
  sanitizeMediaUrl,
  sanitizeTrailer,
  type TrailerDurationTarget,
  type TrailerScript,
} from './trailer.schema.js';

export interface TrailerContext {
  displayName: string;
  headline: string | null;
  bio: string | null;
  accentColor: string;
  tasteNotes: string | null;
  platform: Platform;
  label: string | null;
  handle: string | null;
  url: string;
  preview: LinkPreview | null;
  pageText: string | null;
  notes: string | null;
  mode: 'standard' | 'hype';
  durationTarget?: TrailerDurationTarget;
  avatarUrl?: string | null;
  coverUrl?: string | null;
  autoCoverUrl?: string | null;
}

interface TrailerMediaOption {
  url: string;
  label: string;
}

export const MIN_SCENE_MS_BY_MODE: Record<TrailerContext['mode'], number> = {
  standard: STANDARD_MIN_SCENE_MS,
  hype: HYPE_MIN_SCENE_MS,
};

export interface TrailerResult {
  script: TrailerScript;
  source: 'claude' | 'local';
  model: string | null;
}

const HYPE_PROMPT = `Você é o LoopGate AI e escreve trailers ULTRARRÁPIDOS (estilo brainrot/dopamina) para apresentar a rede social ou site de uma pessoa dentro de uma mini tela.
Objetivo: em poucos segundos quem assiste entende tudo o que a pessoa faz e por que vale seguir.
Regras:
- Português do Brasil. 9 a 12 cenas, cada uma com 700 a 1300 ms. Frases curtíssimas (até 4 palavras nas cenas statement/title, listas com 3 a 4 itens de 1 a 2 palavras).
- Ritmo: gancho (title) → quem é → o que faz → prova (stat ou lista) → vibe (quote curta) → convite (cta). Pode repetir micro-cenas statement em sequência para dar ritmo.
- Use só fatos informados (bio, texto da página, Open Graph, notas). Sem inventar números: se não houver número concreto, use stat com valores qualitativos curtos (ex.: value "TOP", "24/7", "NOVO").
- Emoji permitido em até 4 cenas, um por cena, coerente com o conteúdo.
- mood deve ser "hype". palette: 3 cores vibrantes e contrastantes coerentes com a cor de destaque e a plataforma.
- Textos em caixa normal; o visual já é agressivo. Nada ofensivo, nada de clickbait falso.
- Campo media: só aceita uma das URLs listadas no briefing, copiada caractere por caractere, ou null. Nunca invente, encurte nem monte uma URL. Se o briefing não trouxer imagem, media é null em todas as cenas.
- Distribua as imagens entre as cenas: a foto de perfil combina com a abertura, a capa da rede ou a imagem do link combinam com cenas de prova e com o convite final. Deixe media null nas cenas que devem ficar só com tipografia. Não repita a mesma imagem em cenas seguidas.
- Campo mediaFit: "cover" quando a imagem pode preencher a tela, "contain" quando for logo ou arte que não pode ser cortada. Com media null, mediaFit também é null.`;

const SYSTEM_PROMPT = `Você escreve roteiros de mini trailers para a página de links de uma pessoa (estilo Apple: minimalista, elegante, direto).
Cada trailer roda em loop dentro de uma mini tela de celular e apresenta UMA rede social ou site dessa pessoa.
Regras:
- Escreva em português do Brasil, com naturalidade. Nada de exageros publicitários, nada de emojis em excesso.
- Use só o que foi informado sobre a pessoa e sobre a rede. Não invente números, prêmios ou fatos; se não houver dado concreto, prefira frases de posicionamento.
- Adapte tom, ritmo e paleta ao gosto descrito nas notas da pessoa e à natureza da plataforma.
- Escreva de 4 a 6 cenas. Quatro cenas é o mínimo absoluto: nunca entregue um roteiro com menos de quatro cenas, nem com três, nem com duas.
- Textos curtos: title até 40 caracteres, statement até 60, quote até 140, itens de lista até 28, até 4 itens, stat com value curto (ex.: "+120", "10 anos").
- A primeira cena é sempre "title" com o nome ou a marca; a última é sempre "cta" convidando a abrir a rede. Entre elas use pelo menos duas cenas de conteúdo (statement, list, stat ou quote).
- palette: 2 ou 3 cores hex harmoniosas com a cor de destaque informada e com a identidade da plataforma.
- durationMs entre 1800 e 4500.
- Campo media: só aceita uma das URLs listadas no briefing, copiada caractere por caractere, ou null. Nunca invente, encurte nem monte uma URL. Se o briefing não trouxer imagem, media é null em todas as cenas.
- Distribua as imagens entre as cenas: a foto de perfil combina com a cena de abertura, a capa da rede ou a imagem do link combinam com as cenas de prova e com o convite final. Deixe media null nas cenas que devem ficar só com tipografia.
- Campo mediaFit: "cover" quando a imagem pode preencher a tela, "contain" quando for logo ou arte que não pode ser cortada. Com media null, mediaFit também é null.`;

@Injectable()
export class TrailerService {
  private readonly logger = new Logger(TrailerService.name);
  private readonly client: Anthropic | null;

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {
    this.client = env.anthropicApiKey ? new Anthropic({ apiKey: env.anthropicApiKey, maxRetries: 2, timeout: 60_000 }) : null;
  }

  get claudeEnabled(): boolean {
    return this.client !== null;
  }

  async generate(context: TrailerContext): Promise<TrailerResult> {
    const fallbackPalette = this.defaultPalette(context);
    const limits = { ...this.limits(context), allowedMedia: this.mediaOptions(context).map((option) => option.url) };
    if (this.client) {
      try {
        const script = await this.generateWithClaude(this.client, context);
        return { script: sanitizeTrailer(script, fallbackPalette, limits), source: 'claude', model: this.env.claudeModel };
      } catch (error) {
        this.logger.warn(`Claude trailer generation failed, using local script: ${(error as Error).message}`);
      }
    }
    const local = context.mode === 'hype' ? this.generateHypeLocally(context, fallbackPalette) : this.generateLocally(context, fallbackPalette);
    return { script: sanitizeTrailer(local, fallbackPalette, limits), source: 'local', model: null };
  }

  private limits(context: Pick<TrailerContext, 'mode' | 'durationTarget'>) {
    const shared = {
      target: context.durationTarget ?? DEFAULT_TRAILER_DURATION_TARGET,
      minSceneMs: MIN_SCENE_MS_BY_MODE[context.mode],
    };
    return context.mode === 'hype' ? { maxScenes: 12, minDuration: 600, ...shared } : shared;
  }

  private mediaOptions(context: TrailerContext): TrailerMediaOption[] {
    const candidates: Array<[string | null | undefined, string]> = [
      [context.avatarUrl, 'Foto de perfil da pessoa'],
      [context.coverUrl, 'Capa escolhida para o link'],
      [context.autoCoverUrl, 'Capa da rede social'],
      [context.preview?.image, 'Imagem do link (Open Graph)'],
    ];
    const seen = new Set<string>();
    const options: TrailerMediaOption[] = [];
    for (const [value, label] of candidates) {
      const url = sanitizeMediaUrl(value);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      options.push({ url, label });
    }
    return options;
  }

  private applyMedia(scenes: TrailerScript['scenes'], options: TrailerMediaOption[]): void {
    if (options.length === 0) return;
    const order: number[] = [];
    for (const index of [0, scenes.length - 1, 1, scenes.length - 2, 2]) {
      if (index >= 0 && index < scenes.length && !order.includes(index)) order.push(index);
    }
    options.forEach((option, position) => {
      const index = order[position];
      if (index === undefined) return;
      scenes[index] = { ...scenes[index]!, media: option.url, mediaFit: 'cover' };
    });
  }

  private generateHypeLocally(context: TrailerContext, palette: string[]): TrailerScript {
    const spec = PLATFORMS[context.platform];
    const first = context.displayName.split(/\s+/)[0] ?? context.displayName;
    const handle = context.handle ? (context.platform === 'WHATSAPP' || context.platform === 'EMAIL' ? context.handle : `@${context.handle}`) : null;
    const source = [context.notes, context.preview?.description, context.bio, context.pageText].find((v) => v && v.trim().length > 0) ?? '';
    const words = source
      .split(/[,.;:•|\n]/)
      .map((p) => p.trim())
      .filter((p) => p.length > 2 && p.length <= 22)
      .slice(0, 4);
    const scene = (kind: TrailerScript['scenes'][number]['kind'], text: string, extra: Partial<TrailerScript['scenes'][number]> = {}) => ({
      kind,
      text,
      sub: null,
      items: null,
      value: null,
      emoji: null,
      media: null,
      mediaFit: null,
      durationMs: 950,
      ...extra,
    });
    const scenes: TrailerScript['scenes'] = [
      scene('title', first, { sub: context.headline, durationMs: 1100 }),
      scene('statement', `no ${spec.name}`, { sub: handle, durationMs: 800 }),
      scene('statement', context.headline ?? 'Conteúdo direto.', { durationMs: 900 }),
    ];
    if (words.length >= 2) scenes.push(scene('list', 'Você encontra', { items: words, durationMs: 1300 }));
    scenes.push(scene('stat', 'novidades', { value: 'TOP', emoji: '⚡', durationMs: 900 }));
    if (context.bio) scenes.push(scene('quote', context.bio.slice(0, 80), { durationMs: 1200 }));
    scenes.push(scene('statement', 'Sem enrolação.', { durationMs: 750 }));
    scenes.push(scene('statement', 'Vai lá.', { emoji: '👇', durationMs: 700 }));
    scenes.push(scene('cta', `Abrir ${spec.name}`, { sub: handle, durationMs: 1200 }));
    this.applyMedia(scenes, this.mediaOptions(context));
    return { mood: 'hype', palette, headline: context.displayName, tagline: context.headline ?? spec.name, scenes, hashtags: [] };
  }

  private async generateWithClaude(client: Anthropic, context: TrailerContext): Promise<TrailerScript> {
    const spec = PLATFORMS[context.platform];
    const media = this.mediaOptions(context);
    const facts = [
      `Nome: ${context.displayName}`,
      context.headline ? `Título: ${context.headline}` : null,
      context.bio ? `Bio: ${context.bio}` : null,
      `Cor de destaque: ${context.accentColor}`,
      context.tasteNotes ? `Gosto e preferências da pessoa: ${context.tasteNotes}` : null,
      `Plataforma: ${spec.name}`,
      context.handle ? `Usuário na plataforma: ${context.handle}` : null,
      context.label ? `Nome que a pessoa deu ao botão: ${context.label}` : null,
      `URL: ${context.url}`,
      context.preview?.title ? `Título da página (Open Graph): ${context.preview.title}` : null,
      context.preview?.description ? `Descrição da página (Open Graph): ${context.preview.description}` : null,
      context.notes ? `O que a pessoa contou sobre o conteúdo dessa rede: ${context.notes}` : null,
      context.pageText ? `Conteúdo extraído da página do link:\n${context.pageText}` : null,
      media.length > 0
        ? `Imagens disponíveis para o campo media das cenas (use a URL exatamente como está escrita, nunca outra):\n${media
            .map((option) => `- ${option.label}: ${option.url}`)
            .join('\n')}`
        : 'Nenhuma imagem disponível: deixe media e mediaFit como null em todas as cenas.',
    ].filter(Boolean);

    const response = await client.messages.parse({
      model: this.env.claudeModel,
      max_tokens: 4000,
      system: context.mode === 'hype' ? HYPE_PROMPT : SYSTEM_PROMPT,
      output_config: { effort: context.mode === 'hype' ? 'medium' : 'low', format: zodOutputFormat(TrailerScriptSchema) },
      messages: [{ role: 'user', content: `Crie o roteiro do mini trailer com base nestes dados:\n\n${facts.join('\n')}` }],
    });
    if (response.stop_reason === 'refusal') {
      throw new Error(`Claude declined (${response.stop_details?.category ?? 'unknown'})`);
    }
    if (!response.parsed_output) {
      throw new Error('Claude returned an unparseable trailer');
    }
    return response.parsed_output;
  }

  private generateLocally(context: TrailerContext, palette: string[]): TrailerScript {
    const spec = PLATFORMS[context.platform];
    const first = context.displayName.split(/\s+/)[0] ?? context.displayName;
    const handle = context.handle ? (context.platform === 'WHATSAPP' || context.platform === 'EMAIL' ? context.handle : `@${context.handle}`) : null;
    const topic = context.notes?.trim() || context.preview?.description?.trim() || context.bio?.trim() || null;
    const items = topic
      ? topic
          .split(/[,.;•\n]/)
          .map((part) => part.trim())
          .filter((part) => part.length > 2 && part.length <= 28)
          .slice(0, 4)
      : [];
    const scene = (kind: TrailerScript['scenes'][number]['kind'], text: string, extra: Partial<TrailerScript['scenes'][number]> = {}) => ({
      kind,
      text,
      sub: null,
      items: null,
      value: null,
      emoji: null,
      media: null,
      mediaFit: null,
      durationMs: 2600,
      ...extra,
    });
    const scenes: TrailerScript['scenes'] = [];
    const used = new Set<string>();
    const add = (candidate: TrailerScript['scenes'][number] | null) => {
      if (!candidate) return;
      const key = candidate.text.trim().toLowerCase();
      if (!key || used.has(key)) return;
      used.add(key);
      scenes.push(candidate);
    };
    add(scene('title', context.displayName, { sub: context.headline, durationMs: 2800 }));
    add(scene('statement', `${first} no ${spec.name}`, { sub: handle, durationMs: 2400 }));
    if (items.length >= 2) add(scene('list', 'Por lá você encontra', { items, durationMs: 3400 }));
    const extras = [
      topic ? scene('quote', topic.slice(0, 140), { durationMs: 3600 }) : null,
      context.preview?.title?.trim() ? scene('statement', context.preview.title.trim().slice(0, 60), { durationMs: 2600 }) : null,
      context.headline?.trim() ? scene('statement', context.headline.trim().slice(0, 60), { durationMs: 2400 }) : null,
      context.bio?.trim() ? scene('quote', context.bio.trim().slice(0, 140), { durationMs: 3400 }) : null,
      handle ? scene('stat', spec.name, { value: handle.slice(0, 12), durationMs: 2400 }) : null,
      scene('statement', PLATFORM_TAGLINE[context.platform] ?? 'Conteúdo novo toda semana.', { durationMs: 2600 }),
    ];
    for (const extra of extras) {
      if (scenes.length >= 3) break;
      add(extra);
    }
    const ctaText = context.label?.trim() || spec.name;
    scenes.push(scene('cta', used.has(ctaText.toLowerCase()) ? `Abrir ${spec.name}` : ctaText, { sub: 'Toque para abrir', durationMs: 2400 }));
    this.applyMedia(scenes, this.mediaOptions(context));
    return {
      mood: 'elegant',
      palette,
      headline: context.displayName,
      tagline: context.headline ?? `${spec.name} de ${first}`,
      scenes,
      hashtags: [],
    };
  }

  private defaultPalette(context: TrailerContext): string[] {
    const platformColor = PLATFORM_COLORS[context.platform] ?? '#0066FF';
    return [context.accentColor.toUpperCase(), platformColor.toUpperCase()];
  }
}

const PLATFORM_COLORS: Partial<Record<Platform, string>> = {
  INSTAGRAM: '#D62976',
  TIKTOK: '#1F1F1F',
  YOUTUBE: '#FF0000',
  X: '#1F1F1F',
  LINKEDIN: '#0A66C2',
  GITHUB: '#24292F',
  WHATSAPP: '#25D366',
  TELEGRAM: '#26A5E4',
  FACEBOOK: '#0866FF',
  THREADS: '#1F1F1F',
  PINTEREST: '#BD081C',
  SPOTIFY: '#1ED760',
  TWITCH: '#9146FF',
  DISCORD: '#5865F2',
  BEHANCE: '#1769FF',
  DRIBBBLE: '#EA4C89',
  MEDIUM: '#1F1F1F',
  SUBSTACK: '#FF6719',
  EMAIL: '#007AFF',
  WEBSITE: '#5E5CE6',
  CUSTOM: '#8E8E93',
};

const PLATFORM_TAGLINE: Partial<Record<Platform, string>> = {
  INSTAGRAM: 'Bastidores, rotina e novidades.',
  TIKTOK: 'Vídeos curtos, ideias rápidas.',
  YOUTUBE: 'Conteúdo em vídeo, sem pressa.',
  X: 'Pensamentos em tempo real.',
  LINKEDIN: 'Carreira, projetos e aprendizados.',
  GITHUB: 'Código aberto e projetos.',
  WHATSAPP: 'Fale direto comigo.',
  TELEGRAM: 'Canal com avisos e conteúdos.',
  SPOTIFY: 'Para ouvir onde você estiver.',
  TWITCH: 'Ao vivo, com a comunidade.',
  DISCORD: 'Comunidade e conversa.',
  SUBSTACK: 'Textos longos, por e-mail.',
  MEDIUM: 'Artigos e reflexões.',
  WEBSITE: 'Tudo em um só lugar.',
  EMAIL: 'Um e-mail e a gente conversa.',
};
