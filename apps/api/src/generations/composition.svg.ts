import type { CompositionShape, ImageComposition } from './composition.schema.js';

export const ALLOWED_SVG_ELEMENTS: ReadonlySet<string> = new Set([
  'svg',
  'title',
  'defs',
  'g',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'path',
  'text',
  'tspan',
  'linearGradient',
  'radialGradient',
  'stop',
  'clipPath',
  'mask',
  'filter',
  'feTurbulence',
  'feColorMatrix',
  'feGaussianBlur',
  'feComposite',
  'feBlend',
  'feFlood',
  'feOffset',
  'feMerge',
  'feMergeNode',
]);

export const ALLOWED_SVG_ATTRIBUTES: ReadonlySet<string> = new Set([
  'id',
  'class',
  'width',
  'height',
  'viewBox',
  'preserveAspectRatio',
  'xmlns',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'opacity',
  'transform',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'd',
  'points',
  'offset',
  'stop-color',
  'stop-opacity',
  'gradientUnits',
  'gradientTransform',
  'spreadMethod',
  'font-family',
  'font-size',
  'font-weight',
  'letter-spacing',
  'text-anchor',
  'dominant-baseline',
  'filter',
  'clip-path',
  'mask',
  'maskUnits',
  'clipPathUnits',
  'filterUnits',
  'primitiveUnits',
  'result',
  'in',
  'in2',
  'mode',
  'type',
  'values',
  'baseFrequency',
  'numOctaves',
  'seed',
  'stitchTiles',
  'stdDeviation',
  'dx',
  'dy',
  'flood-color',
  'flood-opacity',
  'color-interpolation-filters',
  'shape-rendering',
]);

export const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

const FORBIDDEN_VALUE = /javascript:|vbscript:|data:|@import|expression\(|behavior:|<|>|\\/i;
const INTERNAL_REFERENCE = /^url\(#[A-Za-z0-9_:.-]+\)$/;
const NAMED_ENTITY = /&(?:amp|lt|gt|quot|apos|#39);/g;

export class UnsafeSvgError extends Error {}

interface Attribute {
  name: string;
  value: string;
}

function assertValue(element: string, attribute: Attribute): void {
  const { name, value } = attribute;
  if (name === 'xmlns') {
    if (value !== SVG_NAMESPACE) {
      throw new UnsafeSvgError(`o atributo xmlns de <${element}> aponta para fora do SVG`);
    }
    return;
  }
  if (FORBIDDEN_VALUE.test(value)) {
    throw new UnsafeSvgError(`o atributo ${name} de <${element}> carrega conteúdo proibido`);
  }
  if (value.includes('://')) {
    throw new UnsafeSvgError(`o atributo ${name} de <${element}> aponta para um endereço externo`);
  }
  for (const reference of value.match(/url\([^)]*\)?/g) ?? []) {
    if (!INTERNAL_REFERENCE.test(reference)) {
      throw new UnsafeSvgError(`o atributo ${name} de <${element}> referencia ${reference} fora do próprio arquivo`);
    }
  }
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x20 || code === 0x7f) {
      throw new UnsafeSvgError(`o atributo ${name} de <${element}> tem caractere de controle`);
    }
  }
}

function assertText(text: string): void {
  const withoutEntities = text.replace(NAMED_ENTITY, '');
  if (withoutEntities.includes('&')) {
    throw new UnsafeSvgError('o texto da composição tem uma entidade XML que não é permitida');
  }
  if (withoutEntities.includes('>')) {
    throw new UnsafeSvgError('o texto da composição tem um caractere de marcação não escapado');
  }
}

export function assertSafeSvg(svg: string): string {
  if (!svg.startsWith('<svg')) {
    throw new UnsafeSvgError('a composição não começa com o elemento svg');
  }
  let index = 0;
  const length = svg.length;
  while (index < length) {
    const open = svg.indexOf('<', index);
    if (open === -1) {
      assertText(svg.slice(index));
      break;
    }
    assertText(svg.slice(index, open));
    const marker = svg[open + 1];
    if (marker === '!' || marker === '?') {
      throw new UnsafeSvgError('a composição tem uma declaração, comentário ou CDATA, o que não é permitido');
    }
    let cursor = open + 1;
    const closing = marker === '/';
    if (closing) cursor += 1;
    const nameStart = cursor;
    while (cursor < length && /[A-Za-z0-9:_-]/.test(svg[cursor]!)) cursor += 1;
    const element = svg.slice(nameStart, cursor);
    if (!ALLOWED_SVG_ELEMENTS.has(element)) {
      throw new UnsafeSvgError(`o elemento <${element || '?'}> não está na lista de permissão da composição`);
    }
    for (;;) {
      while (cursor < length && /\s/.test(svg[cursor]!)) cursor += 1;
      if (cursor >= length) throw new UnsafeSvgError('a composição tem uma tag que nunca fecha');
      const char = svg[cursor]!;
      if (char === '>') {
        cursor += 1;
        break;
      }
      if (char === '/') {
        cursor += 1;
        continue;
      }
      if (closing) {
        throw new UnsafeSvgError(`a tag de fechamento de <${element}> tem conteúdo inesperado`);
      }
      const attributeStart = cursor;
      while (cursor < length && /[A-Za-z0-9:_-]/.test(svg[cursor]!)) cursor += 1;
      const name = svg.slice(attributeStart, cursor);
      if (name.length === 0) {
        throw new UnsafeSvgError(`a tag <${element}> tem um atributo ilegível`);
      }
      if (!ALLOWED_SVG_ATTRIBUTES.has(name)) {
        throw new UnsafeSvgError(`o atributo ${name} de <${element}> não está na lista de permissão da composição`);
      }
      while (cursor < length && /\s/.test(svg[cursor]!)) cursor += 1;
      if (svg[cursor] !== '=') {
        throw new UnsafeSvgError(`o atributo ${name} de <${element}> precisa de um valor entre aspas`);
      }
      cursor += 1;
      while (cursor < length && /\s/.test(svg[cursor]!)) cursor += 1;
      const quote = svg[cursor];
      if (quote !== '"' && quote !== "'") {
        throw new UnsafeSvgError(`o atributo ${name} de <${element}> precisa de um valor entre aspas`);
      }
      cursor += 1;
      const valueStart = cursor;
      const valueEnd = svg.indexOf(quote, cursor);
      if (valueEnd === -1) {
        throw new UnsafeSvgError(`o atributo ${name} de <${element}> tem um valor que nunca fecha`);
      }
      assertValue(element, { name, value: svg.slice(valueStart, valueEnd) });
      cursor = valueEnd + 1;
    }
    index = cursor;
  }
  return svg;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface CompositionCanvas {
  width: number;
  height: number;
  fontFamily: string;
}

export const DEFAULT_CANVAS: CompositionCanvas = {
  width: 1080,
  height: 1350,
  fontFamily: 'Noto Sans, DejaVu Sans, Liberation Sans, sans-serif',
};

export function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars || current.length === 0) {
      current = candidate;
      continue;
    }
    lines.push(current);
    current = word;
    if (lines.length === maxLines) break;
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines.slice(0, maxLines);
}

function number(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function shapeMarkup(shape: CompositionShape, canvas: CompositionCanvas, palette: string[]): string {
  const color = palette[shape.colorIndex] ?? palette[0]!;
  const cx = (shape.x / 100) * canvas.width;
  const cy = (shape.y / 100) * canvas.height;
  const size = (shape.size / 100) * canvas.width;
  const common = `fill="${color}" fill-opacity="${number(shape.opacity)}"`;
  const spin = shape.rotation === 0 ? '' : ` transform="rotate(${number(shape.rotation)} ${number(cx)} ${number(cy)})"`;
  switch (shape.kind) {
    case 'circle':
      return `<circle cx="${number(cx)}" cy="${number(cy)}" r="${number(size / 2)}" ${common}${spin}/>`;
    case 'ring':
      return `<circle cx="${number(cx)}" cy="${number(cy)}" r="${number(size / 2)}" fill="none" stroke="${color}" stroke-opacity="${number(shape.opacity)}" stroke-width="${number(Math.max(4, size / 14))}"${spin}/>`;
    case 'bar':
      return `<rect x="${number(cx - size / 2)}" y="${number(cy - size / 24)}" width="${number(size)}" height="${number(Math.max(6, size / 12))}" rx="${number(Math.max(3, size / 24))}" ${common}${spin}/>`;
    case 'triangle': {
      const half = size / 2;
      const points = `${number(cx)},${number(cy - half)} ${number(cx + half)},${number(cy + half)} ${number(cx - half)},${number(cy + half)}`;
      return `<polygon points="${points}" ${common}${spin}/>`;
    }
    case 'arc': {
      const radius = size / 2;
      const path = `M ${number(cx - radius)} ${number(cy)} A ${number(radius)} ${number(radius)} 0 0 1 ${number(cx + radius)} ${number(cy)}`;
      return `<path d="${path}" fill="none" stroke="${color}" stroke-opacity="${number(shape.opacity)}" stroke-width="${number(Math.max(4, size / 16))}" stroke-linecap="round"${spin}/>`;
    }
    case 'dots': {
      const step = Math.max(14, size / 5);
      const dots: string[] = [];
      for (let row = 0; row < 5; row++) {
        for (let column = 0; column < 5; column++) {
          dots.push(
            `<circle cx="${number(cx - size / 2 + column * step)}" cy="${number(cy - size / 2 + row * step)}" r="${number(Math.max(2, step / 7))}" ${common}/>`,
          );
        }
      }
      return `<g${spin}>${dots.join('')}</g>`;
    }
  }
}

function backgroundMarkup(composition: ImageComposition, canvas: CompositionCanvas): { defs: string; body: string } {
  const palette = composition.palette;
  const base = palette[composition.background.colorIndex] ?? palette[0]!;
  const accent = palette[composition.background.accentIndex] ?? palette[palette.length - 1]!;
  const rect = (fill: string) => `<rect x="0" y="0" width="${canvas.width}" height="${canvas.height}" fill="${fill}"/>`;
  if (composition.background.kind === 'solid') {
    return { defs: '', body: rect(base) };
  }
  if (composition.background.kind === 'radial') {
    const defs =
      `<radialGradient id="bg" cx="0.5" cy="0.35" r="0.85" gradientUnits="objectBoundingBox">` +
      `<stop offset="0" stop-color="${accent}"/><stop offset="1" stop-color="${base}"/></radialGradient>`;
    return { defs, body: rect('url(#bg)') };
  }
  const radians = (composition.background.angle * Math.PI) / 180;
  const x2 = number(0.5 + Math.cos(radians) / 2);
  const y2 = number(0.5 + Math.sin(radians) / 2);
  const x1 = number(0.5 - Math.cos(radians) / 2);
  const y1 = number(0.5 - Math.sin(radians) / 2);
  const defs =
    `<linearGradient id="bg" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" gradientUnits="objectBoundingBox">` +
    `<stop offset="0" stop-color="${base}"/><stop offset="1" stop-color="${accent}"/></linearGradient>`;
  return { defs, body: rect('url(#bg)') };
}

function readableInk(hex: string): string {
  const red = Number.parseInt(hex.slice(1, 3), 16);
  const green = Number.parseInt(hex.slice(3, 5), 16);
  const blue = Number.parseInt(hex.slice(5, 7), 16);
  const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
  return luminance > 0.55 ? '#101014' : '#FFFFFF';
}

interface TextBlock {
  x: number;
  y: number;
  anchor: 'start' | 'middle';
  maxChars: number;
}

const BLOCK_BY_LAYOUT: Record<ImageComposition['layout'], (canvas: CompositionCanvas) => TextBlock> = {
  stack: (canvas) => ({ x: canvas.width * 0.09, y: canvas.height * 0.58, anchor: 'start', maxChars: 15 }),
  split: (canvas) => ({ x: canvas.width * 0.09, y: canvas.height * 0.62, anchor: 'start', maxChars: 15 }),
  frame: (canvas) => ({ x: canvas.width / 2, y: canvas.height * 0.42, anchor: 'middle', maxChars: 14 }),
  banner: (canvas) => ({ x: canvas.width / 2, y: canvas.height * 0.46, anchor: 'middle', maxChars: 14 }),
  grid: (canvas) => ({ x: canvas.width * 0.09, y: canvas.height * 0.63, anchor: 'start', maxChars: 15 }),
};

function layoutOverlay(composition: ImageComposition, canvas: CompositionCanvas, ink: string): string {
  const palette = composition.palette;
  const accent = palette[Math.min(palette.length - 1, composition.background.accentIndex)] ?? palette[0]!;
  switch (composition.layout) {
    case 'split':
      return `<rect x="0" y="${number(canvas.height * 0.55)}" width="${canvas.width}" height="${number(canvas.height * 0.45)}" fill="${accent}" fill-opacity="0.16"/>`;
    case 'frame':
      return `<rect x="${number(canvas.width * 0.06)}" y="${number(canvas.height * 0.05)}" width="${number(canvas.width * 0.88)}" height="${number(canvas.height * 0.9)}" fill="none" stroke="${ink}" stroke-opacity="0.45" stroke-width="3"/>`;
    case 'banner':
      return (
        `<rect x="${number(canvas.width * 0.12)}" y="${number(canvas.height * 0.3)}" width="${number(canvas.width * 0.76)}" height="2" fill="${ink}" fill-opacity="0.5"/>` +
        `<rect x="${number(canvas.width * 0.12)}" y="${number(canvas.height * 0.62)}" width="${number(canvas.width * 0.76)}" height="2" fill="${ink}" fill-opacity="0.5"/>`
      );
    case 'grid': {
      const lines: string[] = [];
      for (let step = 1; step < 4; step++) {
        const x = (canvas.width / 4) * step;
        lines.push(`<rect x="${number(x)}" y="0" width="1" height="${canvas.height}" fill="${ink}" fill-opacity="0.12"/>`);
      }
      return lines.join('');
    }
    default:
      return '';
  }
}

function textMarkup(composition: ImageComposition, canvas: CompositionCanvas, ink: string): string {
  const block = BLOCK_BY_LAYOUT[composition.layout](canvas);
  const headlineSize = canvas.width * 0.093;
  const lines = wrapText(composition.headline, block.maxChars, 3);
  const parts: string[] = [];
  let cursor = block.y;
  if (composition.kicker) {
    parts.push(
      `<text x="${number(block.x)}" y="${number(cursor)}" font-family="${canvas.fontFamily}" font-size="${number(canvas.width * 0.026)}" font-weight="600" letter-spacing="${number(canvas.width * 0.004)}" fill="${ink}" fill-opacity="0.72" text-anchor="${block.anchor}">${escapeXml(composition.kicker.toUpperCase())}</text>`,
    );
    cursor += canvas.width * 0.055;
  }
  for (const line of lines) {
    cursor += headlineSize * 0.92;
    parts.push(
      `<text x="${number(block.x)}" y="${number(cursor)}" font-family="${canvas.fontFamily}" font-size="${number(headlineSize)}" font-weight="700" fill="${ink}" text-anchor="${block.anchor}">${escapeXml(line)}</text>`,
    );
  }
  if (composition.subhead) {
    const subheadSize = canvas.width * 0.032;
    const subheadLines = wrapText(composition.subhead, Math.round(block.maxChars * 2.4), 3);
    cursor += subheadSize * 1.4;
    for (const line of subheadLines) {
      parts.push(
        `<text x="${number(block.x)}" y="${number(cursor)}" font-family="${canvas.fontFamily}" font-size="${number(subheadSize)}" font-weight="400" fill="${ink}" fill-opacity="0.82" text-anchor="${block.anchor}">${escapeXml(line)}</text>`,
      );
      cursor += subheadSize * 1.35;
    }
  }
  if (composition.badge) {
    const badgeSize = canvas.width * 0.024;
    const badgeWidth = Math.min(canvas.width * 0.6, composition.badge.length * badgeSize * 0.72 + badgeSize * 2.2);
    const badgeX = block.anchor === 'middle' ? canvas.width / 2 - badgeWidth / 2 : block.x;
    const badgeY = canvas.height * 0.88;
    parts.push(
      `<rect x="${number(badgeX)}" y="${number(badgeY)}" width="${number(badgeWidth)}" height="${number(badgeSize * 2.4)}" rx="${number(badgeSize * 1.2)}" fill="${ink}" fill-opacity="0.14"/>`,
      `<text x="${number(badgeX + badgeWidth / 2)}" y="${number(badgeY + badgeSize * 1.58)}" font-family="${canvas.fontFamily}" font-size="${number(badgeSize)}" font-weight="600" letter-spacing="${number(canvas.width * 0.002)}" fill="${ink}" text-anchor="middle">${escapeXml(composition.badge.toUpperCase())}</text>`,
    );
  }
  return parts.join('');
}

export function renderCompositionSvg(composition: ImageComposition, canvas: CompositionCanvas = DEFAULT_CANVAS): string {
  const background = backgroundMarkup(composition, canvas);
  const ink = readableInk(composition.palette[composition.background.colorIndex] ?? composition.palette[0]!);
  const texture = composition.texture
    ? `<filter id="grain" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">` +
      `<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" stitchTiles="stitch" result="noise"/>` +
      `<feColorMatrix in="noise" type="saturate" values="0"/></filter>`
    : '';
  const textureBody = composition.texture
    ? `<rect x="0" y="0" width="${canvas.width}" height="${canvas.height}" filter="url(#grain)" opacity="0.07"/>`
    : '';
  const defs = background.defs || texture ? `<defs>${background.defs}${texture}</defs>` : '';
  const shapes = composition.shapes.map((shape) => shapeMarkup(shape, canvas, composition.palette)).join('');
  const svg =
    `<svg xmlns="${SVG_NAMESPACE}" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${canvas.width} ${canvas.height}">` +
    defs +
    background.body +
    shapes +
    layoutOverlay(composition, canvas, ink) +
    textureBody +
    textMarkup(composition, canvas, ink) +
    `</svg>`;
  return assertSafeSvg(svg);
}
