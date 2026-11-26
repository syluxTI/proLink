import { describe, expect, it } from 'vitest';
import { normalizeUsername } from './username.js';

describe('normalizeUsername', () => {
  it('lowercases and trims valid usernames', () => {
    expect(normalizeUsername('  Luis.H ')).toBe('luis.h');
    expect(normalizeUsername('ana_souza-99')).toBe('ana_souza-99');
  });

  it.each(['ab', '.abc', 'abc.', 'a..b', 'a__b', 'with space', 'emoji😀', 'x'.repeat(31)])('rejects %s', (input) => {
    expect(() => normalizeUsername(input)).toThrow();
  });

  it.each(['admin', 'api', 'app', 'entrar', 'login', 'me'])('rejects reserved name %s', (input) => {
    expect(() => normalizeUsername(input)).toThrow();
  });
});
