import { describe, expect, it } from 'vitest';
import { canonicalJson, isRenderFormat, scriptHash } from './render.hash.js';
import type { TrailerScript } from '../trailers/trailer.schema.js';

function script(overrides: Partial<TrailerScript> = {}): TrailerScript {
  return {
    mood: 'bold',
    palette: ['#0066FF', '#101010'],
    headline: 'Loja aberta',
    tagline: 'Entrega no mesmo dia',
    scenes: [
      { kind: 'title', text: 'Loja aberta', sub: null, items: null, value: null, emoji: null, media: null, mediaFit: null, durationMs: 5000 },
      { kind: 'cta', text: 'Ver mais', sub: null, items: null, value: null, emoji: null, media: null, mediaFit: null, durationMs: 10000 },
    ],
    hashtags: ['loja'],
    ...overrides,
  };
}

describe('canonicalJson', () => {
  it('sorts object keys at every depth', () => {
    const a = canonicalJson({ b: 1, a: { d: 2, c: [{ f: 3, e: 4 }] } });
    const b = canonicalJson({ a: { c: [{ e: 4, f: 3 }], d: 2 }, b: 1 });

    expect(a).toBe(b);
    expect(a).toBe('{"a":{"c":[{"e":4,"f":3}],"d":2},"b":1}');
  });

  it('keeps array order, which carries meaning in a script', () => {
    expect(canonicalJson([1, 2])).not.toBe(canonicalJson([2, 1]));
  });
});

describe('scriptHash', () => {
  it('is stable across key ordering of the same script', () => {
    const base = script();
    const reordered: TrailerScript = {
      hashtags: base.hashtags,
      scenes: base.scenes.map((scene) => ({
        durationMs: scene.durationMs,
        mediaFit: scene.mediaFit,
        media: scene.media,
        emoji: scene.emoji,
        value: scene.value,
        items: scene.items,
        sub: scene.sub,
        text: scene.text,
        kind: scene.kind,
      })),
      tagline: base.tagline,
      headline: base.headline,
      palette: base.palette,
      mood: base.mood,
    };

    expect(scriptHash(base)).toBe(scriptHash(reordered));
  });

  it('is a sha256 hex digest', () => {
    expect(scriptHash(script())).toMatch(/^[0-9a-f]{64}$/);
  });

  it('changes when any scene text changes', () => {
    const edited = script({
      scenes: [
        { kind: 'title', text: 'Loja fechada', sub: null, items: null, value: null, emoji: null, media: null, mediaFit: null, durationMs: 5000 },
        { kind: 'cta', text: 'Ver mais', sub: null, items: null, value: null, emoji: null, media: null, mediaFit: null, durationMs: 10000 },
      ],
    });

    expect(scriptHash(edited)).not.toBe(scriptHash(script()));
  });

  it('changes when a scene duration changes', () => {
    const edited = script({
      scenes: [
        { kind: 'title', text: 'Loja aberta', sub: null, items: null, value: null, emoji: null, media: null, mediaFit: null, durationMs: 6000 },
        { kind: 'cta', text: 'Ver mais', sub: null, items: null, value: null, emoji: null, media: null, mediaFit: null, durationMs: 9000 },
      ],
    });

    expect(scriptHash(edited)).not.toBe(scriptHash(script()));
  });
});

describe('isRenderFormat', () => {
  it('accepts the three supported aspect ratios', () => {
    expect(isRenderFormat('9:16')).toBe(true);
    expect(isRenderFormat('1:1')).toBe(true);
    expect(isRenderFormat('16:9')).toBe(true);
  });

  it('rejects anything else', () => {
    expect(isRenderFormat('4:5')).toBe(false);
  });
});
