import type { MediaKind } from '../generated/prisma/enums.js';
import type { ProfileInsight } from '../generated/prisma/client.js';
import { ProfileAnalysisSchema, analysisIsUsable, type ProfileAnalysis } from './profile-insight.schema.js';

export const PROMPT_MAX_CHARS = 1800;
export const BRIEF_MAX_CHARS = 400;

export interface StoredInsight {
  analysis: ProfileAnalysis | null;
  usable: boolean;
  gaps: string[];
}

export function readInsight(insight: Pick<ProfileInsight, 'raw' | 'summary'>): StoredInsight {
  const raw = insight.raw as { analysis?: unknown; material?: { gaps?: unknown } } | null;
  const parsed = ProfileAnalysisSchema.safeParse(raw?.analysis);
  if (!parsed.success) {
    return { analysis: null, usable: false, gaps: ['a análise do perfil não pôde ser lida; refaça a análise'] };
  }
  const analysis = parsed.data;
  const materialGaps = Array.isArray(raw?.material?.gaps)
    ? (raw.material.gaps as unknown[]).filter((gap): gap is string => typeof gap === 'string')
    : [];
  const gaps = analysis.missingContext.length > 0 ? analysis.missingContext : materialGaps;
  return { analysis, usable: analysisIsUsable(analysis), gaps };
}

export function insightGaps(insight: Pick<ProfileInsight, 'raw' | 'summary'>): string[] {
  const stored = readInsight(insight);
  if (stored.usable) return [];
  return stored.gaps.length > 0 ? stored.gaps : ['descreva o nicho, o público e o tom de voz do perfil'];
}

function bullet(label: string, value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? `${label}: ${trimmed}` : null;
}

function joined(label: string, values: string[]): string | null {
  return values.length > 0 ? `${label}: ${values.join(', ')}` : null;
}

export function buildGenerationPrompt(kind: MediaKind, analysis: ProfileAnalysis, brief?: string | null): string {
  const target = kind === 'VIDEO' ? 'vídeo curto vertical' : 'imagem';
  const cleanBrief = brief?.replace(/\s+/g, ' ').trim().slice(0, BRIEF_MAX_CHARS) ?? '';
  const lines = [
    `Crie ${kind === 'VIDEO' ? 'um' : 'uma'} ${target} para a presença digital descrita abaixo, com aderência total ao nicho, à linguagem, à paleta e ao posicionamento.`,
    cleanBrief ? `Pedido do criador: ${cleanBrief}` : null,
    bullet('Nicho', analysis.niche),
    joined('Subnichos', analysis.subNiches),
    bullet('Posicionamento', analysis.positioning),
    bullet('Proposta de valor', analysis.valueProposition),
    bullet('Público-alvo', analysis.audience),
    bullet('Linguagem', analysis.language),
    bullet('Tom de voz', analysis.toneOfVoice),
    bullet('Identidade visual', analysis.visualIdentity),
    joined('Paleta obrigatória', analysis.palette),
    joined('Formatos recorrentes', analysis.formats),
    joined('Temas predominantes', analysis.themes),
    joined('Preferências editoriais', analysis.editorialPreferences),
    bullet('Estrutura narrativa', analysis.narrativeStructure),
    joined('O que torna o conteúdo reconhecível', analysis.recognizableTraits),
    kind === 'VIDEO'
      ? 'Movimento discreto e contínuo, sem texto na tela, sem logotipos, sem marcas registradas e sem rostos de pessoas reais.'
      : 'Sem texto na imagem, sem logotipos, sem marcas registradas e sem rostos de pessoas reais.',
  ].filter((line): line is string => line !== null);
  return lines.join('\n').slice(0, PROMPT_MAX_CHARS);
}
