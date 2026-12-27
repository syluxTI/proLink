import { chains } from './scroll-chain.directive';

const SPAN = 400;

describe('chains', () => {
  it('deixa o painel rolar sozinho no meio do conteudo', () => {
    expect(chains(30, 120, SPAN)).toBe(false);
    expect(chains(-30, 120, SPAN)).toBe(false);
  });

  it('passa o scroll para o modal ao chegar no fim', () => {
    expect(chains(30, SPAN, SPAN)).toBe(true);
    expect(chains(30, SPAN - 0.5, SPAN)).toBe(true);
  });

  it('passa o scroll para o modal ao chegar no inicio', () => {
    expect(chains(-30, 0, SPAN)).toBe(true);
  });

  it('nao passa o scroll ao puxar para dentro a partir do limite', () => {
    expect(chains(-30, SPAN, SPAN)).toBe(false);
    expect(chains(30, 0, SPAN)).toBe(false);
  });

  it('passa o scroll quando o painel nao rola', () => {
    expect(chains(30, 0, 0)).toBe(true);
    expect(chains(-30, 0, 0)).toBe(true);
  });

  it('ignora toque parado', () => {
    expect(chains(0, 0, SPAN)).toBe(false);
    expect(chains(0, SPAN, SPAN)).toBe(false);
  });
});
