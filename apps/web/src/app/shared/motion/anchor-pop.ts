export interface Caixa {
  top: number;
  bottom: number;
  left: number;
  width: number;
}

export interface Lugar {
  x: number;
  y: number;
  above: boolean;
}

export const POP_MARGIN = 12;
export const POP_GAP = 6;

export function placeAbove(anchor: Caixa, largura: number, altura: number, vw: number, vh: number, lado?: boolean): Lugar {
  const abaixo = vh - anchor.bottom - POP_GAP - POP_MARGIN;
  const acima = anchor.top - POP_GAP - POP_MARGIN;
  const above = lado ?? (abaixo < altura && acima > abaixo);

  const y = Math.round(above ? anchor.top - POP_GAP - altura : anchor.bottom + POP_GAP);

  const meio = anchor.left + anchor.width / 2;
  const minimo = POP_MARGIN + largura / 2;
  const maximo = vw - POP_MARGIN - largura / 2;
  const x = Math.round(maximo < minimo ? vw / 2 : Math.min(Math.max(meio, minimo), maximo));

  return { x, y, above };
}
