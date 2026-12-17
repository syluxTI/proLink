import { resolveLocale } from './locale-resolver';
import { matchLocale } from './locales';

describe('matchLocale', () => {
  it('keeps an exact supported tag', () => {
    expect(matchLocale('en-GB')).toBe('en-GB');
  });

  it('maps a regional variant to the closest supported locale', () => {
    expect(matchLocale('pt-PT')).toBe('pt-BR');
    expect(matchLocale('en-AU')).toBe('en-GB');
    expect(matchLocale('es-419')).toBe('es-ES');
    expect(matchLocale('zh-Hant-TW')).toBe('zh-CN');
  });

  it('falls back to the language when the region is unknown', () => {
    expect(matchLocale('de-CH')).toBe('de-DE');
    expect(matchLocale('ar')).toBe('ar-SA');
  });

  it('returns null for languages we do not ship', () => {
    expect(matchLocale('ru-RU')).toBeNull();
    expect(matchLocale('')).toBeNull();
  });
});

describe('resolveLocale', () => {
  it('always honours the stored choice', () => {
    const decision = resolveLocale({ stored: 'ja-JP', browserLanguages: ['pt-BR'], country: 'BR' });
    expect(decision.locale).toBe('ja-JP');
    expect(decision.source).toBe('manual');
  });

  it('lets the query parameter win over the detected country', () => {
    const decision = resolveLocale({ query: 'he-IL', browserLanguages: ['pt-BR'], country: 'FR' });
    expect(decision.locale).toBe('he-IL');
    expect(decision.source).toBe('query');
  });

  it('follows the country of the visitor', () => {
    const decision = resolveLocale({ browserLanguages: ['pt-BR', 'en-US'], country: 'JP' });
    expect(decision.locale).toBe('ja-JP');
    expect(decision.source).toBe('region');
  });

  it('picks the regional variant of the country', () => {
    expect(resolveLocale({ browserLanguages: ['en-US'], country: 'GB' }).locale).toBe('en-GB');
    expect(resolveLocale({ browserLanguages: ['pt-PT'], country: 'PT' }).locale).toBe('pt-BR');
    expect(resolveLocale({ browserLanguages: ['es-MX'], country: 'AR' }).locale).toBe('es-ES');
  });

  it('notes when the country language is also spoken by the browser', () => {
    const decision = resolveLocale({ browserLanguages: ['de-DE'], country: 'AT' });
    expect(decision.locale).toBe('de-DE');
    expect(decision.candidates[0]?.reason).toBe('region-confirmed-by-browser');
  });

  it('falls back to the browser when the country is not covered', () => {
    const decision = resolveLocale({ browserLanguages: ['fr-FR', 'en-US'], country: 'RU' });
    expect(decision.locale).toBe('fr-FR');
    expect(decision.source).toBe('browser');
  });

  it('falls back to the browser when there is no geolocation at all', () => {
    const decision = resolveLocale({ browserLanguages: ['es-ES'], country: null });
    expect(decision.locale).toBe('es-ES');
    expect(decision.source).toBe('browser');
  });

  it('answers the neutral default when nothing matches', () => {
    const decision = resolveLocale({ browserLanguages: ['ru-RU'], country: 'RU' });
    expect(decision.locale).toBe('en-US');
    expect(decision.source).toBe('default');
  });

  it('accepts the languages reported by the server as a browser signal', () => {
    const decision = resolveLocale({ headerLanguages: ['fr-FR', 'en-US'], country: 'RU' });
    expect(decision.locale).toBe('fr-FR');
  });
});
