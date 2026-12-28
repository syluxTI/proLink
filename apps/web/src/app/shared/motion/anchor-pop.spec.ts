import { POP_MARGIN, pickSide, shiftX } from './anchor-pop';

const H = 200;
const LIVRE = { above: 9999, below: 9999 };

describe('pickSide', () => {
  it('abre para baixo quando ha espaco visivel', () => {
    expect(pickSide(H, { above: 300, below: 300 }, LIVRE)).toBe(false);
  });

  it('abre para cima quando o botao esta perto do rodape', () => {
    expect(pickSide(H, { above: 500, below: 60 }, LIVRE)).toBe(true);
  });

  it('abre para baixo quando o botao esta perto do topo', () => {
    expect(pickSide(H, { above: 30, below: 600 }, LIVRE)).toBe(false);
  });

  it('o recorte do ancestral manda quando nada cabe na area visivel', () => {
    expect(pickSide(H, { above: 150, below: 90 }, { above: 150, below: 400 })).toBe(false);
    expect(pickSide(H, { above: 90, below: 150 }, { above: 400, below: 150 })).toBe(true);
  });

  it('cabendo dos dois lados do recorte fica no lado mais visivel', () => {
    expect(pickSide(H, { above: 150, below: 90 }, { above: 400, below: 400 })).toBe(true);
    expect(pickSide(H, { above: 90, below: 150 }, { above: 400, below: 400 })).toBe(false);
  });

  it('sem caber em nenhum lado fica no lado com mais espaco', () => {
    expect(pickSide(H, { above: 120, below: 80 }, { above: 120, below: 80 })).toBe(true);
    expect(pickSide(H, { above: 80, below: 120 }, { above: 80, below: 120 })).toBe(false);
  });

  it('mantem o lado atual enquanto ele couber no recorte', () => {
    expect(pickSide(H, { above: 500, below: 20 }, LIVRE, false)).toBe(false);
    expect(pickSide(H, { above: 20, below: 500 }, LIVRE, true)).toBe(true);
  });

  it('troca o lado mantido quando ele passa a ser recortado', () => {
    expect(pickSide(H, { above: 500, below: 20 }, { above: 500, below: 20 }, false)).toBe(true);
  });
});

describe('shiftX', () => {
  const W = 272;

  it('nao desloca quando o botao esta no meio', () => {
    expect(shiftX(195, W, 0, 390)).toBe(0);
  });

  it('empurra para dentro pela esquerda e pela direita', () => {
    const esquerda = shiftX(30, W, 0, 390);
    expect(30 + esquerda - W / 2).toBeGreaterThanOrEqual(POP_MARGIN);
    const direita = shiftX(370, W, 0, 390);
    expect(370 + direita + W / 2).toBeLessThanOrEqual(390 - POP_MARGIN);
  });

  it('centraliza no conteiner quando ele e mais estreito que o pop', () => {
    expect(shiftX(40, W, 0, 200)).toBe(60);
  });

  it('fica dentro das laterais em qualquer ancora', () => {
    for (let centro = 20; centro <= 370; centro += 13) {
      const x = centro + shiftX(centro, W, 14, 376);
      expect(x - W / 2).toBeGreaterThanOrEqual(14 + POP_MARGIN - 1);
      expect(x + W / 2).toBeLessThanOrEqual(376 - POP_MARGIN + 1);
    }
  });
});
