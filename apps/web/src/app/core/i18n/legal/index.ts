import { LOCALES, type LocaleCode } from '../locales';
import { legalPt } from './pt';
import type { LegalLanguage, LegalLibrary } from './legal.types';

const LOADERS: Record<LegalLanguage, () => Promise<LegalLibrary>> = {
  pt: () => Promise.resolve(legalPt),
  en: () => import('./en').then((module) => module.legalEn),
};

export function legalLanguageFor(locale: LocaleCode): LegalLanguage {
  return LOCALES[locale].language === 'pt' ? 'pt' : 'en';
}

export function loadLegalDocuments(locale: LocaleCode): Promise<LegalLibrary> {
  return LOADERS[legalLanguageFor(locale)]();
}

export * from './legal.types';
