import { describe, expect, it } from 'vitest';
import { normalizeHttpUrl, normalizeMailto } from './url.js';

describe('normalizeHttpUrl', () => {
  it('adds https when the scheme is missing', () => {
    expect(normalizeHttpUrl('github.com/luish')).toBe('https://github.com/luish');
  });

  it('keeps valid http and https urls', () => {
    expect(normalizeHttpUrl('https://example.com/path?x=1')).toBe('https://example.com/path?x=1');
    expect(normalizeHttpUrl('http://example.com')).toBe('http://example.com/');
  });

  it.each(['javascript:alert(1)', 'data:text/html,hi', 'ftp://example.com', 'file:///etc/passwd'])('rejects %s', (input) => {
    expect(() => normalizeHttpUrl(input)).toThrow();
  });

  it.each(['http://localhost/x', 'http://127.0.0.1/x', 'http://192.168.0.1/admin', 'http://10.0.0.5', 'http://intranet'])(
    'rejects private or local host %s',
    (input) => {
      expect(() => normalizeHttpUrl(input)).toThrow();
    },
  );

  it('rejects embedded credentials and oversize urls', () => {
    expect(() => normalizeHttpUrl('https://user:pass@example.com')).toThrow();
    expect(() => normalizeHttpUrl(`https://example.com/${'a'.repeat(2100)}`)).toThrow();
  });
});

describe('normalizeMailto', () => {
  it('normalizes e-mail addresses', () => {
    expect(normalizeMailto('Luis@Example.com')).toBe('mailto:luis@example.com');
    expect(normalizeMailto('mailto:a@b.co')).toBe('mailto:a@b.co');
  });

  it('rejects invalid addresses', () => {
    expect(() => normalizeMailto('not-an-email')).toThrow();
  });
});
