import { POP_MARGIN, placeAbove } from './anchor-pop';

const VW = 390;
const VH = 800;
const W = 236;
const H = 300;

describe('placeAbove', () => {
  it('abre para baixo quando ha espaco', () => {
    const lugar = placeAbove({ top: 100, bottom: 140, left: 170, width: 44 }, W, H, VW, VH);
    expect(lugar.above).toBe(false);
    expect(lugar.y).toBe(149);
  });

  it('abre para cima quando o botao esta no rodape', () => {
    const lugar = placeAbove({ top: 700, bottom: 744, left: 170, width: 44 }, W, H, VW, VH);
    expect(lugar.above).toBe(true);
    expect(lugar.y).toBe(700 - 9 - H);
    expect(lugar.y).toBeGreaterThanOrEqual(POP_MARGIN);
  });

  it('nao deixa o popover sair pela esquerda', () => {
    const lugar = placeAbove({ top: 100, bottom: 140, left: 8, width: 44 }, W, H, VW, VH);
    expect(lugar.x - W / 2).toBeGreaterThanOrEqual(POP_MARGIN);
  });

  it('nao deixa o popover sair pela direita', () => {
    const lugar = placeAbove({ top: 100, bottom: 140, left: 350, width: 44 }, W, H, VW, VH);
    expect(lugar.x + W / 2).toBeLessThanOrEqual(VW - POP_MARGIN);
  });

  it('mantem o popover dentro da tela em qualquer ancora', () => {
    for (let top = 0; top <= VH - 44; top += 37) {
      for (let left = 0; left <= VW - 44; left += 29) {
        const lugar = placeAbove({ top, bottom: top + 44, left, width: 44 }, W, H, VW, VH);
        expect(lugar.y).toBeGreaterThanOrEqual(POP_MARGIN);
        expect(lugar.y + H).toBeLessThanOrEqual(VH - POP_MARGIN + 1);
        expect(lugar.x - W / 2).toBeGreaterThanOrEqual(POP_MARGIN - 1);
        expect(lugar.x + W / 2).toBeLessThanOrEqual(VW - POP_MARGIN + 1);
      }
    }
  });
});
