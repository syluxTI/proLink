import { describe, expect, it } from 'vitest';
import {
  ALLOWED_SVG_ATTRIBUTES,
  ALLOWED_SVG_ELEMENTS,
  DEFAULT_CANVAS,
  UnsafeSvgError,
  assertSafeSvg,
  escapeXml,
  renderCompositionSvg,
  SVG_NAMESPACE,
  wrapText,
} from './composition.svg.js';
import { localComposition, sanitizeComposition, type ImageComposition } from './composition.schema.js';

function composition(overrides: Partial<ImageComposition> = {}): ImageComposition {
  return sanitizeComposition({
    mood: 'bold',
    layout: 'stack',
    palette: ['#101014', '#F5F3EF', '#6C63FF'],
    background: { kind: 'linear', angle: 140, colorIndex: 0, accentIndex: 2 },
    kicker: 'noivas em Sao Paulo',
    headline: 'Confeitaria autoral',
    subhead: 'Bolos sob encomenda com assinatura propria',
    badge: 'encomendas',
    shapes: [
      { kind: 'circle', x: 70, y: 20, size: 40, rotation: 0, colorIndex: 2, opacity: 0.4 },
      { kind: 'ring', x: 20, y: 80, size: 30, rotation: 15, colorIndex: 1, opacity: 0.3 },
      { kind: 'bar', x: 50, y: 50, size: 60, rotation: -8, colorIndex: 1, opacity: 0.2 },
      { kind: 'triangle', x: 30, y: 40, size: 20, rotation: 30, colorIndex: 2, opacity: 0.25 },
      { kind: 'arc', x: 60, y: 70, size: 35, rotation: 0, colorIndex: 1, opacity: 0.3 },
      { kind: 'dots', x: 80, y: 60, size: 25, rotation: 0, colorIndex: 2, opacity: 0.2 },
    ],
    texture: true,
    ...overrides,
  });
}

describe('renderCompositionSvg', () => {
  it('renders a self-contained svg at the requested canvas', () => {
    const svg = renderCompositionSvg(composition(), { width: 1080, height: 1350, fontFamily: 'Noto Sans, sans-serif' });
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('width="1080"');
    expect(svg).toContain('height="1350"');
    expect(svg).toContain('viewBox="0 0 1080 1350"');
    expect(svg.endsWith('</svg>')).toBe(true);
  });

  it('puts the authored copy on the canvas', () => {
    const svg = renderCompositionSvg(composition());
    expect(svg).toContain('Confeitaria');
    expect(svg).toContain('ENCOMENDAS');
    expect(svg).toContain('NOIVAS EM SAO PAULO');
  });

  it('never reaches outside the file for a font, an image or a stylesheet', () => {
    const svg = renderCompositionSvg(composition());
    const body = svg.replace(`xmlns="${SVG_NAMESPACE}"`, '');
    expect(body).not.toContain('http');
    expect(body).not.toContain('@font-face');
    expect(body).not.toContain('<image');
    expect(body).not.toContain('<style');
    const references = svg.match(/url\([^)]*\)/g) ?? [];
    expect(references.filter((reference) => !reference.startsWith('url(#'))).toEqual([]);
  });

  it('renders every layout and background the schema allows', () => {
    for (const layout of ['stack', 'split', 'frame', 'banner', 'grid'] as const) {
      for (const kind of ['solid', 'linear', 'radial'] as const) {
        const svg = renderCompositionSvg(
          composition({ layout, background: { kind, angle: 200, colorIndex: 1, accentIndex: 0 } }),
        );
        expect(() => assertSafeSvg(svg)).not.toThrow();
      }
    }
  });

  it('renders the local fallback composition too', () => {
    expect(() => renderCompositionSvg(localComposition(null))).not.toThrow();
  });

  it('keeps hostile copy from becoming markup', () => {
    const hostile = composition({ headline: 'Bolos </text><script>alert(1)</script>' });
    const svg = renderCompositionSvg(hostile);
    expect(svg).not.toContain('<script');
    expect(svg).not.toContain('</script>');
    expect(svg).not.toContain('<text></text>');
    expect(() => assertSafeSvg(svg)).not.toThrow();
  });
});

describe('assertSafeSvg', () => {
  const canvas = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 10 10">`;

  it('accepts the markup the renderer produces', () => {
    expect(assertSafeSvg(renderCompositionSvg(composition(), DEFAULT_CANVAS))).toContain('<svg');
  });

  it('refuses a script element', () => {
    expect(() => assertSafeSvg(`${canvas}<script>alert(1)</script></svg>`)).toThrow(UnsafeSvgError);
  });

  it('refuses foreignObject', () => {
    expect(() => assertSafeSvg(`${canvas}<foreignObject width="10" height="10"></foreignObject></svg>`)).toThrow(
      UnsafeSvgError,
    );
  });

  it('refuses an external image reference', () => {
    expect(() => assertSafeSvg(`${canvas}<image href="https://evil.example/a.png"/></svg>`)).toThrow(UnsafeSvgError);
  });

  it('refuses an xlink href even on an allowed element', () => {
    expect(() => assertSafeSvg(`${canvas}<text xlink:href="https://evil.example">oi</text></svg>`)).toThrow(UnsafeSvgError);
  });

  it('refuses an event handler attribute', () => {
    expect(() => assertSafeSvg(`${canvas}<rect width="1" height="1" onload="alert(1)"/></svg>`)).toThrow(UnsafeSvgError);
  });

  it('refuses a javascript or data url inside a paint attribute', () => {
    expect(() => assertSafeSvg(`${canvas}<rect width="1" height="1" fill="url(https://evil.example/x)"/></svg>`)).toThrow(
      UnsafeSvgError,
    );
    expect(() => assertSafeSvg(`${canvas}<rect width="1" height="1" fill="url(data:image/png;base64,AA)"/></svg>`)).toThrow(
      UnsafeSvgError,
    );
  });

  it('refuses a doctype, a comment or a processing instruction', () => {
    expect(() => assertSafeSvg(`<svg xmlns="http://www.w3.org/2000/svg"><!DOCTYPE svg></svg>`)).toThrow(UnsafeSvgError);
    expect(() => assertSafeSvg(`<svg xmlns="http://www.w3.org/2000/svg"><!-- oi --></svg>`)).toThrow(UnsafeSvgError);
    expect(() => assertSafeSvg(`<svg xmlns="http://www.w3.org/2000/svg"><?php echo 1;?></svg>`)).toThrow(UnsafeSvgError);
  });

  it('refuses a foreign namespace on the root element', () => {
    expect(() => assertSafeSvg(`<svg xmlns="https://evil.example/ns"></svg>`)).toThrow(UnsafeSvgError);
  });

  it('refuses an unescaped entity in the text', () => {
    expect(() => assertSafeSvg(`${canvas}<text>&xxe;</text></svg>`)).toThrow(UnsafeSvgError);
  });

  it('refuses anything that is not an svg document', () => {
    expect(() => assertSafeSvg('<html><body>oi</body></html>')).toThrow(UnsafeSvgError);
  });

  it('keeps the allowlists free of anything that loads a remote file', () => {
    for (const element of ['script', 'foreignObject', 'image', 'use', 'animate', 'set', 'style']) {
      expect(ALLOWED_SVG_ELEMENTS.has(element)).toBe(false);
    }
    for (const attribute of ['href', 'xlink:href', 'style', 'onload', 'onclick']) {
      expect(ALLOWED_SVG_ATTRIBUTES.has(attribute)).toBe(false);
    }
  });
});

describe('text helpers', () => {
  it('wraps a headline into at most the lines asked for', () => {
    expect(wrapText('confeitaria autoral com ingredientes locais', 15, 3)).toEqual([
      'confeitaria',
      'autoral com',
      'ingredientes',
    ]);
  });

  it('keeps a word that is longer than the line on its own line', () => {
    expect(wrapText('superlongsingleword tail', 5, 2)).toEqual(['superlongsingleword', 'tail']);
  });

  it('escapes every character that could open a tag', () => {
    expect(escapeXml(`<a href="x">&'`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
  });
});
