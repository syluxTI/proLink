import { Inject, Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import {
  FALLBACK_PALETTE,
  ImageCompositionSchema,
  localComposition,
  sanitizeComposition,
  type ImageComposition,
} from './composition.schema.js';
import type { ProfileAnalysis } from './profile-insight.schema.js';

export const COMPOSER_SYSTEM_PROMPT = `Você é o diretor de arte do LoopGate e desenha COMPOSIÇÕES GRÁFICAS VETORIAIS para a presença digital de um criador.
Você não desenha fotografias, não desenha pessoas, não desenha objetos ilustrados: você escolhe tipografia, cor, proporção e formas geométricas simples, e um renderizador nosso transforma a sua resposta em um arquivo de imagem.
Regras:
- Responda só com o objeto pedido. Nada de SVG, nada de código, nada de explicação.
- palette: 2 a 5 cores hexadecimais no formato #RRGGBB, coerentes com a identidade descrita. A primeira cor é o fundo.
- headline: até 36 caracteres, em português do Brasil, sem emoji, sem aspas, sem hashtag. É a frase que vai grande na peça.
- kicker: até 24 caracteres (quem é o público ou o nicho) ou null. subhead: até 72 caracteres (a proposta de valor) ou null. badge: até 16 caracteres (um selo curto) ou null.
- shapes: de 2 a 10 formas geométricas. x, y de 0 a 100 (porcentagem da tela), size de 2 a 90, rotation de -180 a 180, colorIndex apontando para um índice da palette, opacity de 0.05 a 1.
- background.colorIndex e background.accentIndex apontam para índices da palette. angle de 0 a 360.
- Nada de texto que prometa foto, filmagem ou resultado fotográfico. Nada de marca registrada, nome de empresa real ou nome de pessoa real.
- Use só os fatos informados. Não invente número, prêmio ou depoimento.`;

export interface CompositionRequest {
  jobId: string;
  prompt: string;
  analysis: ProfileAnalysis | null;
}

export interface CompositionResult {
  composition: ImageComposition;
  source: 'claude' | 'local';
  model: string | null;
}

@Injectable()
export class ClaudeComposerService {
  private readonly logger = new Logger(ClaudeComposerService.name);
  private readonly client: Anthropic | null;

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {
    this.client = env.anthropicApiKey ? new Anthropic({ apiKey: env.anthropicApiKey, maxRetries: 2, timeout: 60_000 }) : null;
  }

  get claudeEnabled(): boolean {
    return this.client !== null;
  }

  async compose(request: CompositionRequest): Promise<CompositionResult> {
    const fallbackPalette = this.paletteFor(request.analysis);
    if (this.client) {
      try {
        const authored = await this.ask(this.client, request);
        return { composition: sanitizeComposition(authored, fallbackPalette), source: 'claude', model: this.env.claudeModel };
      } catch (error) {
        this.logger.warn(
          `Claude não entregou uma composição utilizável para a geração ${request.jobId}, usando a composição local: ${(error as Error).message}`,
        );
      }
    } else {
      this.logger.warn(`ANTHROPIC_API_KEY ausente: a geração ${request.jobId} sai com a composição local padrão`);
    }
    return { composition: localComposition(request.analysis, fallbackPalette), source: 'local', model: null };
  }

  private paletteFor(analysis: ProfileAnalysis | null): string[] {
    const palette = (analysis?.palette ?? []).filter((color) => /^#[0-9a-fA-F]{6}$/.test(color));
    return palette.length >= 2 ? palette : [...FALLBACK_PALETTE];
  }

  private async ask(client: Anthropic, request: CompositionRequest): Promise<ImageComposition> {
    const response = await client.messages.parse({
      model: this.env.claudeModel,
      max_tokens: 3000,
      system: COMPOSER_SYSTEM_PROMPT,
      output_config: { effort: 'low', format: zodOutputFormat(ImageCompositionSchema) },
      messages: [{ role: 'user', content: `Desenhe a composição gráfica para este briefing:\n\n${request.prompt}` }],
    });
    if (response.stop_reason === 'refusal') {
      throw new Error(`Claude recusou a composição (${response.stop_details?.category ?? 'desconhecido'})`);
    }
    if (!response.parsed_output) {
      throw new Error('Claude devolveu uma composição que não passou no schema');
    }
    return response.parsed_output;
  }
}
