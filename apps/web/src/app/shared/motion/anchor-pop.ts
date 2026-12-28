export interface Espaco {
  above: number;
  below: number;
}

export const POP_MARGIN = 8;
export const POP_GAP = 6;

export function pickSide(altura: number, visivel: Espaco, recorte: Espaco, manter?: boolean): boolean {
  if (manter !== undefined && (manter ? recorte.above : recorte.below) >= altura) return manter;
  if (visivel.below >= altura) return false;
  if (visivel.above >= altura) return true;
  const cabeAbaixo = recorte.below >= altura;
  const cabeAcima = recorte.above >= altura;
  if (cabeAbaixo !== cabeAcima) return cabeAcima;
  if (cabeAbaixo) return visivel.above > visivel.below;
  return recorte.above > recorte.below;
}

export function shiftX(centro: number, largura: number, esquerda: number, direita: number): number {
  const minimo = esquerda + POP_MARGIN + largura / 2;
  const maximo = direita - POP_MARGIN - largura / 2;
  const alvo = maximo < minimo ? (esquerda + direita) / 2 : Math.min(Math.max(centro, minimo), maximo);
  return Math.round(alvo - centro);
}
