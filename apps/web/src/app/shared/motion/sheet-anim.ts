import { animate, spring } from 'animejs';

export const SHEET_MS = 620;
const SHEET_SPRING = { stiffness: 160, damping: 22, mass: 1 };

type Alvo = Element | null;

export function openSheet(scrim: Alvo, sheet: Alvo): void {
  if (scrim) animate(scrim, { opacity: [0, 1], duration: SHEET_MS, ease: 'outQuad' });
  if (sheet) animate(sheet, { translateY: ['100%', '0%'], duration: SHEET_MS, ease: spring(SHEET_SPRING) });
}

export function closeSheet(scrim: Alvo, sheet: Alvo, done: () => void): void {
  if (!sheet) {
    done();
    return;
  }
  if (scrim) animate(scrim, { opacity: 0, duration: SHEET_MS, ease: 'inOutQuad' });
  animate(sheet, { translateY: '100%', duration: SHEET_MS, ease: 'inOutQuad', onComplete: done });
}
