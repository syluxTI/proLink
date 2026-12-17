export type LegalSlug = 'privacidade' | 'termos';

export type LegalLanguage = 'pt' | 'en';

export interface LegalSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface LegalDocument {
  slug: LegalSlug;
  eyebrow: string;
  title: string;
  lead: string;
  updatedAt: string;
  sections: LegalSection[];
}

export type LegalLibrary = Record<LegalSlug, LegalDocument>;

export const LEGAL_UPDATED_AT = '2026-11-28';

export const LEGAL_CONTACT = 'contato@sylux.com.br';
