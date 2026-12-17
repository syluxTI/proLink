import {
  DEFAULT_LOCALE,
  LOCALES,
  isLocaleCode,
  localeForCountry,
  matchLocale,
  type LocaleCode,
} from './locales';

export type LocaleSource = 'manual' | 'query' | 'browser' | 'region' | 'default';

export interface LocaleCandidate {
  code: LocaleCode;
  score: number;
  source: LocaleSource;
  reason: string;
}

export interface LocaleSignals {
  stored?: string | null;
  query?: string | null;
  browserLanguages?: readonly string[];
  headerLanguages?: readonly string[];
  country?: string | null;
}

export interface LocaleDecision {
  locale: LocaleCode;
  source: LocaleSource;
  countryLocale: LocaleCode | null;
  browserLocales: LocaleCode[];
  candidates: LocaleCandidate[];
}

const MANUAL_SCORE = 1000;
const QUERY_SCORE = 900;
const REGION_SCORE = 500;
const REGION_CONFIRMED_BONUS = 20;
const EXACT_BASE = 100;
const LANGUAGE_BASE = 72;
const POSITION_PENALTY = 6;
const REGION_MATCH_BONUS = 16;

export function resolveLocale(signals: LocaleSignals): LocaleDecision {
  const browserTags = dedupe([...(signals.browserLanguages ?? []), ...(signals.headerLanguages ?? [])]);
  const countryLocale = localeForCountry(signals.country ?? null);
  const browserLocales = dedupe(browserTags.map((tag) => matchLocale(tag)).filter(isLocaleCode));
  const candidates: LocaleCandidate[] = [];

  if (isLocaleCode(signals.stored)) {
    candidates.push({ code: signals.stored, score: MANUAL_SCORE, source: 'manual', reason: 'stored-choice' });
  }

  const fromQuery = matchLocale(signals.query);
  if (fromQuery) {
    candidates.push({ code: fromQuery, score: QUERY_SCORE, source: 'query', reason: 'query-parameter' });
  }

  if (countryLocale) {
    const spoken = browserLocales.some((code) => LOCALES[code].language === LOCALES[countryLocale].language);
    candidates.push({
      code: countryLocale,
      score: REGION_SCORE + (spoken ? REGION_CONFIRMED_BONUS : 0),
      source: 'region',
      reason: spoken ? 'region-confirmed-by-browser' : 'region-primary',
    });
  }

  browserTags.forEach((tag, index) => {
    const matched = matchLocale(tag);
    if (!matched) return;
    const normalized = tag.trim().toLowerCase();
    const exact = normalized === matched.toLowerCase();
    const regionMatch = countryLocale === matched;
    candidates.push({
      code: matched,
      score: (exact ? EXACT_BASE : LANGUAGE_BASE) - index * POSITION_PENALTY + (regionMatch ? REGION_MATCH_BONUS : 0),
      source: 'browser',
      reason: exact ? 'browser-exact' : 'browser-language',
    });
  });

  candidates.push({ code: DEFAULT_LOCALE, score: 0, source: 'default', reason: 'fallback' });
  candidates.sort((a, b) => b.score - a.score);

  const winner = candidates[0]!;
  return {
    locale: winner.code,
    source: winner.source,
    countryLocale,
    browserLocales,
    candidates,
  };
}

export function browserLanguages(view: Window | null): string[] {
  const navigatorRef = view?.navigator;
  if (!navigatorRef) return [];
  const list = Array.isArray(navigatorRef.languages) ? [...navigatorRef.languages] : [];
  if (navigatorRef.language) list.push(navigatorRef.language);
  return dedupe(list.filter((tag): tag is string => typeof tag === 'string' && tag.length > 0));
}

function dedupe<T>(list: readonly T[]): T[] {
  return [...new Set(list)];
}
