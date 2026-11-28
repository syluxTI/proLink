import { describe, expect, it } from 'vitest';
import { payerKey, payerNameScore, payerTokens } from './payer-name.js';

describe('payerTokens', () => {
  it('strips accents, punctuation and particles', () => {
    expect(payerTokens('José da Silva Júnior')).toEqual(['jose', 'silva', 'junior']);
  });

  it('drops single letters that are not names', () => {
    expect(payerTokens('Ana B. Ribeiro')).toEqual(['ana', 'ribeiro']);
  });
});

describe('payerKey', () => {
  it('produces a stable comparable key', () => {
    expect(payerKey('  MARIA  DE   SOUZA ')).toBe('maria souza');
  });
});

describe('payerNameScore', () => {
  it('scores an exact match as 1', () => {
    expect(payerNameScore('Luis Henrique Gomes', 'luis henrique gomes')).toBe(1);
  });

  it('accepts an abbreviated middle name', () => {
    expect(payerNameScore('Luis Henrique Gomes', 'Luis H Gomes')).toBeGreaterThan(0.72);
  });

  it('accepts a declared name shorter than the bank name', () => {
    expect(payerNameScore('Luis Gomes', 'Luis Henrique Dos Santos Gomes')).toBeGreaterThan(0.5);
  });

  it('rejects a different surname', () => {
    expect(payerNameScore('Luis Henrique Gomes', 'Luis Henrique Pereira')).toBe(0);
  });

  it('rejects a different first name', () => {
    expect(payerNameScore('Carla Gomes', 'Luis Gomes')).toBe(0);
  });

  it('rejects empty input', () => {
    expect(payerNameScore('', 'Luis Gomes')).toBe(0);
  });
});
