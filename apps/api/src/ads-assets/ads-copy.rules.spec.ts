import { describe, expect, it } from 'vitest';
import {
  countChars,
  extractJsonObject,
  findForbiddenTerm,
  readStrings,
  sanitizeLine,
  truncateAtWord,
} from './ads-copy.rules.js';

describe('ads-copy rules', () => {
  it('counts characters the way Google counts them, accents included', () => {
    expect(countChars('ação')).toBe(4);
    expect(countChars('Café com pão')).toBe(12);
  });

  it('truncates at a word boundary and never mid word', () => {
    const text = 'Fotografia de casamento em Curitiba e regiao';
    const cut = truncateAtWord(text, 30);
    expect(countChars(cut)).toBeLessThanOrEqual(30);
    expect(text.startsWith(cut)).toBe(true);
    expect(cut.endsWith('casamento')).toBe(true);
  });

  it('drops a trailing connector left by the cut', () => {
    expect(truncateAtWord('Bolos artesanais feitos de fermentacao natural', 32)).toBe('Bolos artesanais feitos');
  });

  it('gives up instead of cutting a single long word', () => {
    expect(truncateAtWord('Supercalifragilisticexpialidocious', 20)).toBe('');
  });

  it('cleans markdown, quotes and shouting out of a line', () => {
    expect(sanitizeLine('  **"PROMOCAO de verao"**  ')).toBe('Promocao de verao');
    expect(sanitizeLine('Fale com a gente!!!')).toBe('Fale com a gente!');
  });

  it('catches forbidden promises and unverifiable superlatives', () => {
    expect(findForbiddenTerm('Resultado garantido em 7 dias')).toBe('garantido');
    expect(findForbiddenTerm('Satisfação 100% assegurada')).toBe('100%');
    expect(findForbiddenTerm('Cafe melhor do mundo')).toBe('melhor do mundo');
    expect(findForbiddenTerm('Somos a melhor opcao')).toBe('o melhor');
    expect(findForbiddenTerm('O número 1 da cidade')).toBe('número 1');
    expect(findForbiddenTerm('Grátis para sempre')).toBe('grátis para sempre');
    expect(findForbiddenTerm('Ganhe dinheiro fácil comigo')).toBe('ganhe dinheiro fácil');
    expect(findForbiddenTerm('Fotografia de casamento em Curitiba')).toBeNull();
  });

  it('reads a JSON object out of markdown fences and surrounding prose', () => {
    const answer = 'Claro! Aqui estão:\n```json\n{"headlines":["Um","Dois"],"businessName":"Studio"}\n```\nQualquer coisa me chame.';
    expect(extractJsonObject(answer)).toEqual({ headlines: ['Um', 'Dois'], businessName: 'Studio' });
  });

  it('reads a JSON object with braces inside strings and a trailing comma', () => {
    const answer = 'texto { solto\n{"headlines":["a } b"],"businessName":"X",}\n';
    expect(extractJsonObject(answer)).toEqual({ headlines: ['a } b'], businessName: 'X' });
  });

  it('returns null when there is no object at all', () => {
    expect(extractJsonObject('nao consegui escrever os textos')).toBeNull();
  });

  it('accepts arrays of strings or of objects with a text field', () => {
    expect(readStrings(['a', 'b'])).toEqual(['a', 'b']);
    expect(readStrings([{ text: 'a' }, { value: 'b' }, 7])).toEqual(['a', 'b']);
    expect(readStrings('solo')).toEqual(['solo']);
    expect(readStrings(undefined)).toEqual([]);
  });
});
