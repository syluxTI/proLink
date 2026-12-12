import { describe, expect, it } from 'vitest';
import { payerKey, payerTokens } from './payer-name.js';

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
