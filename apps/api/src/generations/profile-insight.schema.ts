import { z } from 'zod';

export const ProfileAnalysisSchema = z.object({
  hasEnoughMaterial: z.boolean(),
  missingContext: z.array(z.string()),
  niche: z.string(),
  subNiches: z.array(z.string()),
  positioning: z.string(),
  valueProposition: z.string(),
  audience: z.string(),
  language: z.string(),
  toneOfVoice: z.string(),
  visualIdentity: z.string(),
  palette: z.array(z.string()),
  formats: z.array(z.string()),
  themes: z.array(z.string()),
  editorialPreferences: z.array(z.string()),
  narrativeStructure: z.string(),
  recognizableTraits: z.array(z.string()),
  summary: z.string(),
});

export type ProfileAnalysis = z.infer<typeof ProfileAnalysisSchema>;

export const HEX_COLOR = /^#[0-9a-f]{6}$/i;

const MAX_ITEMS = 8;
const MAX_ITEM_CHARS = 60;
const MAX_TEXT_CHARS = 600;

function text(value: string, limit = MAX_TEXT_CHARS): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, limit);
}

function list(values: string[], limit = MAX_ITEMS): string[] {
  const cleaned = values.map((value) => text(value, MAX_ITEM_CHARS)).filter((value) => value.length > 0);
  return [...new Set(cleaned)].slice(0, limit);
}

export function sanitizeAnalysis(analysis: ProfileAnalysis): ProfileAnalysis {
  const palette = list(analysis.palette, 6)
    .map((color) => color.toUpperCase())
    .filter((color) => HEX_COLOR.test(color));
  return {
    hasEnoughMaterial: analysis.hasEnoughMaterial,
    missingContext: list(analysis.missingContext, 6),
    niche: text(analysis.niche, 120),
    subNiches: list(analysis.subNiches, 6),
    positioning: text(analysis.positioning),
    valueProposition: text(analysis.valueProposition),
    audience: text(analysis.audience),
    language: text(analysis.language, 120),
    toneOfVoice: text(analysis.toneOfVoice),
    visualIdentity: text(analysis.visualIdentity),
    palette,
    formats: list(analysis.formats),
    themes: list(analysis.themes),
    editorialPreferences: list(analysis.editorialPreferences),
    narrativeStructure: text(analysis.narrativeStructure),
    recognizableTraits: list(analysis.recognizableTraits, 6),
    summary: text(analysis.summary),
  };
}

export function insufficientAnalysis(missingContext: string[]): ProfileAnalysis {
  return {
    hasEnoughMaterial: false,
    missingContext: list(missingContext, 6),
    niche: '',
    subNiches: [],
    positioning: '',
    valueProposition: '',
    audience: '',
    language: '',
    toneOfVoice: '',
    visualIdentity: '',
    palette: [],
    formats: [],
    themes: [],
    editorialPreferences: [],
    narrativeStructure: '',
    recognizableTraits: [],
    summary: '',
  };
}

export function analysisIsUsable(analysis: ProfileAnalysis): boolean {
  if (!analysis.hasEnoughMaterial) return false;
  return analysis.niche.length > 0 && analysis.audience.length > 0 && analysis.toneOfVoice.length > 0;
}
