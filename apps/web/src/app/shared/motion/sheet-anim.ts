import { animate, spring } from 'animejs';

export const SHEET_MS = 420;

const SHEET_SPRING = spring({ stiffness: 220, damping: 24, mass: 0.9 });
const SPRING_SPAN = Math.max(0.1, (SHEET_SPRING.settlingDuration - SHEET_SPRING.restDuration) / SHEET_SPRING.settlingDuration);

export function sheetEase(t: number): number {
  if (!(t > 0)) return 0;
  if (t >= 1) return 1;
  return SHEET_SPRING.ease(t * SPRING_SPAN);
}

type Alvo = Element | null;

export function openSheet(scrim: Alvo, sheet: Alvo, ms: number = SHEET_MS): void {
  if (scrim) animate(scrim, { opacity: [0, 1], duration: ms, ease: 'outQuad' });
  if (sheet) animate(sheet, { translateY: ['100%', '0%'], duration: ms, ease: sheetEase });
}

export function closeSheet(scrim: Alvo, sheet: Alvo, done: () => void, ms: number = SHEET_MS): void {
  if (!sheet) {
    done();
    return;
  }
  if (scrim) animate(scrim, { opacity: 0, duration: ms, ease: 'inOutQuad' });
  animate(sheet, { translateY: '100%', duration: ms, ease: 'inOutQuad', onComplete: done });
}
