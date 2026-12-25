import { formatBrl } from '../billing/plans.js';
import {
  type AdAuthorizationConsent,
  type AuthorizationConsentState,
  authorizationConsents,
} from './authorization.js';

export const HEADLINES_MIN = 3;

export const LONG_HEADLINES_MIN = 1;

export const DESCRIPTIONS_MIN = 2;

export const IMAGE_FORMATS = ['marketing', 'square', 'logo'] as const;

export type ImageFormat = (typeof IMAGE_FORMATS)[number];

export interface GeneratedCopy {
  headlines: string[];
  longHeadlines: string[];
  descriptions: string[];
  businessName: string;
}

export type ImageAssets = Record<ImageFormat, string>;

export interface LaunchCandidate extends AuthorizationConsentState {
  budgetCents: number;
  startsAt: Date | null;
  endsAt: Date | null;
  businessName: string | null;
  finalUrl: string | null;
  generatedCopy: unknown;
  imageAssets: unknown;
  channels: { active: boolean }[];
}

const CONSENT_MESSAGE: Record<AdAuthorizationConsent, string> = {
  serving: 'Aceite a autorização de veiculação de anúncios em nome da sua marca, com uso do seu nome e do seu logo.',
  imageRights: 'Declare que você detém os direitos das imagens e dos vídeos que enviou.',
  spend: 'Confirme que o orçamento contratado é gasto em mídia e não é reembolsável depois de veiculado.',
};

function texts(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

export function parseGeneratedCopy(value: unknown): GeneratedCopy | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const businessName = typeof raw.businessName === 'string' ? raw.businessName.trim() : '';
  const headlines = texts(raw.headlines);
  const longHeadlines = texts(raw.longHeadlines);
  const descriptions = texts(raw.descriptions);
  if (businessName.length === 0) return null;
  if (headlines.length < HEADLINES_MIN) return null;
  if (longHeadlines.length < LONG_HEADLINES_MIN) return null;
  if (descriptions.length < DESCRIPTIONS_MIN) return null;
  return { headlines, longHeadlines, descriptions, businessName };
}

export function parseImageAssets(value: unknown): ImageAssets | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const picked = {} as ImageAssets;
  for (const format of IMAGE_FORMATS) {
    const url = raw[format];
    if (typeof url !== 'string' || url.trim().length === 0) return null;
    picked[format] = url.trim();
  }
  return picked;
}

export function isLaunchUrl(value: string | null): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function missingForLaunch(campaign: LaunchCandidate, minimumCents: number): string[] {
  const missing: string[] = [];

  if (campaign.budgetCents < minimumCents) {
    missing.push(`O orçamento mínimo de uma campanha é ${formatBrl(minimumCents)}.`);
  }

  if (!campaign.startsAt || !campaign.endsAt) {
    missing.push('Escolha o período de veiculação da campanha.');
  } else if (campaign.endsAt.getTime() <= campaign.startsAt.getTime()) {
    missing.push('A data final precisa ser depois da data inicial.');
  }

  if (!campaign.channels.some((channel) => channel.active)) {
    missing.push('Escolha ao menos um canal de veiculação.');
  }

  if (!isLaunchUrl(campaign.finalUrl)) {
    missing.push('Informe a página de destino do anúncio com uma URL http ou https.');
  }

  if ((campaign.businessName?.trim() ?? '').length === 0) {
    missing.push('Informe o nome do negócio que aparece no anúncio.');
  }

  const consents = authorizationConsents(campaign);
  for (const key of ['serving', 'imageRights', 'spend'] as const) {
    if (!consents[key]) missing.push(CONSENT_MESSAGE[key]);
  }

  if (!parseGeneratedCopy(campaign.generatedCopy)) {
    missing.push(
      `Aprove os textos do anúncio: pelo menos ${HEADLINES_MIN} títulos, ${LONG_HEADLINES_MIN} título longo e ${DESCRIPTIONS_MIN} descrições.`,
    );
  }

  if (!parseImageAssets(campaign.imageAssets)) {
    missing.push('Escolha as imagens do anúncio nos três formatos: paisagem, quadrada e logo.');
  }

  return missing;
}

export function readyForLaunch(campaign: LaunchCandidate, minimumCents: number): boolean {
  return missingForLaunch(campaign, minimumCents).length === 0;
}

export function assetsComplete(campaign: Pick<LaunchCandidate, 'generatedCopy' | 'imageAssets'>): boolean {
  return parseGeneratedCopy(campaign.generatedCopy) !== null && parseImageAssets(campaign.imageAssets) !== null;
}
