import type { AdObjective } from '../../../core/ads/campaign';

export type PmaxStepKey = 'destination' | 'audience' | 'copy' | 'images' | 'budget' | 'consent';

export type PmaxFormatKey = 'landscape' | 'square' | 'logo';

export interface PmaxFormatSpec {
  key: PmaxFormatKey;
  aspect: number;
  minWidth: number;
  minHeight: number;
}

export interface PmaxImageAssets {
  landscape: string | null;
  square: string | null;
  logo: string | null;
}

export interface PmaxAdCopy {
  headlines: string[];
  longHeadlines: string[];
  descriptions: string[];
}

export interface PmaxConsents {
  broadcast: boolean;
  imageRights: boolean;
  budgetSpend: boolean;
}

export interface PmaxDraftPayload {
  finalUrl: string;
  brandName: string;
  objective: AdObjective | null;
  city: string | null;
  region: string | null;
  radiusKm: number | null;
  language: string | null;
  ageMin: number | null;
  ageMax: number | null;
  searchThemes: string[];
  copy: PmaxAdCopy;
  images: PmaxImageAssets;
  budgetCents: number;
  startsAt: string | null;
  endsAt: string | null;
  consents: PmaxConsents;
}

export interface PmaxDraft {
  id?: string | null;
  status?: string | null;
  finalUrl?: string | null;
  brandName?: string | null;
  objective?: AdObjective | null;
  city?: string | null;
  region?: string | null;
  radiusKm?: number | null;
  language?: string | null;
  ageMin?: number | null;
  ageMax?: number | null;
  searchThemes?: string[] | null;
  copy?: Partial<PmaxAdCopy> | null;
  images?: Partial<PmaxImageAssets> | null;
  budgetCents?: number | null;
  startsAt?: string | null;
  endsAt?: string | null;
  consents?: Partial<PmaxConsents> | null;
  updatedAt?: string | null;
}

export interface PmaxRequirement {
  code: string;
  step?: PmaxStepKey | null;
  message?: string | null;
  field?: string | null;
}

export interface PmaxReadiness {
  ready?: boolean | null;
  missing?: PmaxRequirement[] | null;
}

export interface PmaxCopyRequest {
  finalUrl: string;
  brandName: string;
  objective: AdObjective | null;
  language: string | null;
  city: string | null;
  region: string | null;
  searchThemes: string[];
}

export interface PmaxPublishResult {
  campaignId?: string | null;
  status?: string | null;
}
