export type LocaleCode = 'pt-BR' | 'en-US' | 'en-GB' | 'es-ES' | 'fr-FR' | 'de-DE' | 'ja-JP' | 'zh-CN' | 'ar-SA' | 'he-IL';

export type TextDirection = 'ltr' | 'rtl';

export type MeasurementSystem = 'metric' | 'imperial';

export interface LocaleDefinition {
  code: LocaleCode;
  language: string;
  region: string;
  endonym: string;
  englishName: string;
  dir: TextDirection;
  hourCycle: 'h12' | 'h23';
  measurement: MeasurementSystem;
  displayCurrency: string;
  firstDayOfWeek: 0 | 1 | 6;
}

export const TRANSACTION_CURRENCY = 'BRL';

export const DEFAULT_LOCALE: LocaleCode = 'en-US';

export const BASE_LOCALE: LocaleCode = 'pt-BR';

export const LOCALES: Record<LocaleCode, LocaleDefinition> = {
  'pt-BR': {
    code: 'pt-BR',
    language: 'pt',
    region: 'BR',
    endonym: 'Português (Brasil)',
    englishName: 'Portuguese (Brazil)',
    dir: 'ltr',
    hourCycle: 'h23',
    measurement: 'metric',
    displayCurrency: 'BRL',
    firstDayOfWeek: 0,
  },
  'en-US': {
    code: 'en-US',
    language: 'en',
    region: 'US',
    endonym: 'English (United States)',
    englishName: 'English (United States)',
    dir: 'ltr',
    hourCycle: 'h12',
    measurement: 'imperial',
    displayCurrency: 'USD',
    firstDayOfWeek: 0,
  },
  'en-GB': {
    code: 'en-GB',
    language: 'en',
    region: 'GB',
    endonym: 'English (United Kingdom)',
    englishName: 'English (United Kingdom)',
    dir: 'ltr',
    hourCycle: 'h23',
    measurement: 'metric',
    displayCurrency: 'GBP',
    firstDayOfWeek: 1,
  },
  'es-ES': {
    code: 'es-ES',
    language: 'es',
    region: 'ES',
    endonym: 'Español (España)',
    englishName: 'Spanish (Spain)',
    dir: 'ltr',
    hourCycle: 'h23',
    measurement: 'metric',
    displayCurrency: 'EUR',
    firstDayOfWeek: 1,
  },
  'fr-FR': {
    code: 'fr-FR',
    language: 'fr',
    region: 'FR',
    endonym: 'Français (France)',
    englishName: 'French (France)',
    dir: 'ltr',
    hourCycle: 'h23',
    measurement: 'metric',
    displayCurrency: 'EUR',
    firstDayOfWeek: 1,
  },
  'de-DE': {
    code: 'de-DE',
    language: 'de',
    region: 'DE',
    endonym: 'Deutsch (Deutschland)',
    englishName: 'German (Germany)',
    dir: 'ltr',
    hourCycle: 'h23',
    measurement: 'metric',
    displayCurrency: 'EUR',
    firstDayOfWeek: 1,
  },
  'ja-JP': {
    code: 'ja-JP',
    language: 'ja',
    region: 'JP',
    endonym: '日本語 (日本)',
    englishName: 'Japanese (Japan)',
    dir: 'ltr',
    hourCycle: 'h23',
    measurement: 'metric',
    displayCurrency: 'JPY',
    firstDayOfWeek: 0,
  },
  'zh-CN': {
    code: 'zh-CN',
    language: 'zh',
    region: 'CN',
    endonym: '简体中文 (中国)',
    englishName: 'Chinese Simplified (China)',
    dir: 'ltr',
    hourCycle: 'h23',
    measurement: 'metric',
    displayCurrency: 'CNY',
    firstDayOfWeek: 1,
  },
  'ar-SA': {
    code: 'ar-SA',
    language: 'ar',
    region: 'SA',
    endonym: 'العربية (السعودية)',
    englishName: 'Arabic (Saudi Arabia)',
    dir: 'rtl',
    hourCycle: 'h12',
    measurement: 'metric',
    displayCurrency: 'SAR',
    firstDayOfWeek: 6,
  },
  'he-IL': {
    code: 'he-IL',
    language: 'he',
    region: 'IL',
    endonym: 'עברית (ישראל)',
    englishName: 'Hebrew (Israel)',
    dir: 'rtl',
    hourCycle: 'h23',
    measurement: 'metric',
    displayCurrency: 'ILS',
    firstDayOfWeek: 0,
  },
};

export const LOCALE_CODES = Object.keys(LOCALES) as LocaleCode[];

export const LANGUAGE_FALLBACK: Record<string, LocaleCode> = {
  pt: 'pt-BR',
  en: 'en-US',
  es: 'es-ES',
  ca: 'es-ES',
  gl: 'es-ES',
  fr: 'fr-FR',
  de: 'de-DE',
  ja: 'ja-JP',
  zh: 'zh-CN',
  ar: 'ar-SA',
  he: 'he-IL',
  iw: 'he-IL',
};

const REGIONAL_VARIANTS: Record<string, LocaleCode> = {
  'pt-pt': 'pt-BR',
  'pt-ao': 'pt-BR',
  'pt-mz': 'pt-BR',
  'en-gb': 'en-GB',
  'en-au': 'en-GB',
  'en-nz': 'en-GB',
  'en-ie': 'en-GB',
  'en-za': 'en-GB',
  'en-in': 'en-GB',
  'en-sg': 'en-GB',
  'en-my': 'en-GB',
  'en-ng': 'en-GB',
  'en-ke': 'en-GB',
  'en-gh': 'en-GB',
  'en-pk': 'en-GB',
  'en-ca': 'en-US',
  'en-ph': 'en-US',
  'es-419': 'es-ES',
  'zh-hans': 'zh-CN',
  'zh-hant': 'zh-CN',
  'zh-tw': 'zh-CN',
  'zh-hk': 'zh-CN',
  'zh-mo': 'zh-CN',
  'zh-sg': 'zh-CN',
};

export const COUNTRY_LOCALE: Record<string, LocaleCode> = {
  BR: 'pt-BR',
  PT: 'pt-BR',
  AO: 'pt-BR',
  MZ: 'pt-BR',
  CV: 'pt-BR',
  GW: 'pt-BR',
  ST: 'pt-BR',
  TL: 'pt-BR',
  US: 'en-US',
  CA: 'en-US',
  PH: 'en-US',
  LR: 'en-US',
  GB: 'en-GB',
  IE: 'en-GB',
  AU: 'en-GB',
  NZ: 'en-GB',
  ZA: 'en-GB',
  IN: 'en-GB',
  NG: 'en-GB',
  KE: 'en-GB',
  GH: 'en-GB',
  UG: 'en-GB',
  TZ: 'en-GB',
  ZM: 'en-GB',
  ZW: 'en-GB',
  BW: 'en-GB',
  MY: 'en-GB',
  SG: 'en-GB',
  PK: 'en-GB',
  BD: 'en-GB',
  LK: 'en-GB',
  MT: 'en-GB',
  CY: 'en-GB',
  ES: 'es-ES',
  MX: 'es-ES',
  AR: 'es-ES',
  CO: 'es-ES',
  CL: 'es-ES',
  PE: 'es-ES',
  VE: 'es-ES',
  EC: 'es-ES',
  GT: 'es-ES',
  CU: 'es-ES',
  BO: 'es-ES',
  DO: 'es-ES',
  HN: 'es-ES',
  PY: 'es-ES',
  SV: 'es-ES',
  NI: 'es-ES',
  CR: 'es-ES',
  PA: 'es-ES',
  UY: 'es-ES',
  GQ: 'es-ES',
  PR: 'es-ES',
  FR: 'fr-FR',
  BE: 'fr-FR',
  MC: 'fr-FR',
  LU: 'fr-FR',
  SN: 'fr-FR',
  CI: 'fr-FR',
  ML: 'fr-FR',
  BF: 'fr-FR',
  NE: 'fr-FR',
  TG: 'fr-FR',
  BJ: 'fr-FR',
  GA: 'fr-FR',
  CG: 'fr-FR',
  CD: 'fr-FR',
  CM: 'fr-FR',
  MG: 'fr-FR',
  HT: 'fr-FR',
  DE: 'de-DE',
  AT: 'de-DE',
  CH: 'de-DE',
  LI: 'de-DE',
  JP: 'ja-JP',
  CN: 'zh-CN',
  TW: 'zh-CN',
  HK: 'zh-CN',
  MO: 'zh-CN',
  SA: 'ar-SA',
  AE: 'ar-SA',
  EG: 'ar-SA',
  QA: 'ar-SA',
  KW: 'ar-SA',
  BH: 'ar-SA',
  OM: 'ar-SA',
  JO: 'ar-SA',
  LB: 'ar-SA',
  IQ: 'ar-SA',
  SY: 'ar-SA',
  YE: 'ar-SA',
  LY: 'ar-SA',
  DZ: 'ar-SA',
  MA: 'ar-SA',
  TN: 'ar-SA',
  SD: 'ar-SA',
  PS: 'ar-SA',
  MR: 'ar-SA',
  IL: 'he-IL',
};

export function isLocaleCode(value: string | null | undefined): value is LocaleCode {
  return typeof value === 'string' && value in LOCALES;
}

export function localeDefinition(code: LocaleCode): LocaleDefinition {
  return LOCALES[code];
}

export function matchLocale(tag: string | null | undefined): LocaleCode | null {
  if (!tag) return null;
  const normalized = tag.trim().toLowerCase().replace(/_/g, '-');
  if (normalized.length === 0) return null;

  const exact = LOCALE_CODES.find((code) => code.toLowerCase() === normalized);
  if (exact) return exact;

  const variant = REGIONAL_VARIANTS[normalized];
  if (variant) return variant;

  const [language, second, third] = normalized.split('-');
  if (!language) return null;

  const withScript = [second, third].filter(Boolean).map((part) => `${language}-${part}`);
  for (const candidate of withScript) {
    const mapped = REGIONAL_VARIANTS[candidate];
    if (mapped) return mapped;
  }

  const region = [second, third].find((part) => part && /^[a-z]{2}$/.test(part))?.toUpperCase();
  if (region) {
    const sameLanguage = LOCALE_CODES.find((code) => LOCALES[code].language === language && LOCALES[code].region === region);
    if (sameLanguage) return sameLanguage;
  }

  return LANGUAGE_FALLBACK[language] ?? null;
}

export function localeForCountry(country: string | null | undefined): LocaleCode | null {
  if (!country) return null;
  return COUNTRY_LOCALE[country.trim().toUpperCase()] ?? null;
}
