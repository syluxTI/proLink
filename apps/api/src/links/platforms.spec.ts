import { describe, expect, it } from 'vitest';
import { resolveLink } from './platforms.js';

describe('resolveLink', () => {
  it('builds urls from handles', () => {
    expect(resolveLink('INSTAGRAM', { handle: '@luis.h' })).toEqual({ url: 'https://instagram.com/luis.h', handle: 'luis.h' });
    expect(resolveLink('WHATSAPP', { handle: '+5511999999999' })).toEqual({ url: 'https://wa.me/5511999999999', handle: '+5511999999999' });
    expect(resolveLink('TIKTOK', { handle: 'creator' }).url).toBe('https://www.tiktok.com/@creator');
  });

  it('accepts explicit urls on the platform host', () => {
    expect(resolveLink('GITHUB', { url: 'github.com/luish' }).url).toBe('https://github.com/luish');
    expect(resolveLink('YOUTUBE', { url: 'https://youtu.be/abc' }).url).toBe('https://youtu.be/abc');
  });

  it('rejects urls that point to another host', () => {
    expect(() => resolveLink('INSTAGRAM', { url: 'https://evil.com/x' })).toThrow(/instagram\.com/);
  });

  it('rejects malformed handles', () => {
    expect(() => resolveLink('X', { handle: 'has space' })).toThrow();
    expect(() => resolveLink('WHATSAPP', { handle: 'abc' })).toThrow();
  });

  it('handles e-mail and generic links', () => {
    expect(resolveLink('EMAIL', { handle: 'Me@Example.com' })).toEqual({ url: 'mailto:me@example.com', handle: 'me@example.com' });
    expect(resolveLink('WEBSITE', { url: 'meusite.com.br' }).url).toBe('https://meusite.com.br/');
    expect(() => resolveLink('WEBSITE', {})).toThrow();
  });
});
