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
- Textos em caixa normal; o visual já é agressivo. Nada ofensivo, nada de clickbait falso.`;

const SYSTEM_PROMPT = `Você escreve roteiros de mini trailers para a página de links de uma pessoa (estilo Apple: minimalista, elegante, direto).
Cada trailer roda em loop dentro de uma mini tela de celular e apresenta UMA rede social ou site dessa pessoa.
Regras:
- Escreva em português do Brasil, com naturalidade. Nada de exageros publicitários, nada de emojis em excesso.
- Use só o que foi informado sobre a pessoa e sobre a rede. Não invente números, prêmios ou fatos; se não houver dado concreto, prefira frases de posicionamento.
- Adapte tom, ritmo e paleta ao gosto descrito nas notas da pessoa e à natureza da plataforma.
- 4 a 6 cenas. Textos curtos: title até 40 caracteres, statement até 60, quote até 140, itens de lista até 28, até 4 itens, stat com value curto (ex.: "+120", "10 anos").
- A primeira cena é sempre "title" com o nome ou a marca; a última é sempre "cta" convidando a abrir a rede.
- palette: 2 ou 3 cores hex harmoniosas com a cor de destaque informada e com a identidade da plataforma.
- durationMs entre 1800 e 4500.`;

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
    const limits = this.limits(context);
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
    return { mood: 'hype', palette, headline: context.displayName, tagline: context.headline ?? spec.name, scenes, hashtags: [] };
  }

  private async generateWithClaude(client: Anthropic, context: TrailerContext): Promise<TrailerScript> {
    const spec = PLATFORMS[context.platform];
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
    const scenes: TrailerScript['scenes'] = [
      { kind: 'title', text: context.displayName, sub: context.headline, items: null, value: null, emoji: null, durationMs: 2800 },
    ];
    if (handle) {
      scenes.push({ kind: 'statement', text: `${first} no ${spec.name}`, sub: handle, items: null, value: null, emoji: null, durationMs: 2400 });
    }
    if (items.length >= 2) {
      scenes.push({ kind: 'list', text: 'Por lá você encontra', sub: null, items, value: null, emoji: null, durationMs: 3400 });
    } else if (topic) {
      scenes.push({ kind: 'quote', text: topic.slice(0, 140), sub: null, items: null, value: null, emoji: null, durationMs: 3600 });
    } else {
      scenes.push({ kind: 'statement', text: PLATFORM_TAGLINE[context.platform] ?? 'Conteúdo novo toda semana.', sub: null, items: null, value: null, emoji: null, durationMs: 2600 });
    }
    scenes.push({ kind: 'cta', text: context.label?.trim() || spec.name, sub: 'Toque para abrir', items: null, value: null, emoji: null, durationMs: 2400 });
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
