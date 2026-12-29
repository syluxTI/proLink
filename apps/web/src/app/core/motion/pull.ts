export const PULL_TRIGGER_PX = 92;
export const PULL_MAX_PX = 150;
export const PULL_DAMPING = 0.5;

export function pullsPage(dx: number, dy: number, offsets: number[]): boolean {
  if (dy <= 0 || Math.abs(dx) >= Math.abs(dy)) return false;
  return offsets.every((top) => top <= 0);
}

export function scrollOffsets(target: EventTarget | null, doc: Document): number[] {
  const offsets = [doc.defaultView?.scrollY ?? 0, doc.scrollingElement?.scrollTop ?? 0];
  let node = target instanceof Element ? target : null;
  while (node && node !== doc.documentElement) {
    if (node.scrollHeight > node.clientHeight + 1) offsets.push(node.scrollTop);
    node = node.parentElement;
  }
  return offsets;
}

export function pullDistance(dy: number): number {
  if (!(dy > 0)) return 0;
  return Math.min(PULL_MAX_PX, dy * PULL_DAMPING);
}

export function pullProgress(dy: number): number {
  return Math.min(1, pullDistance(dy) / PULL_TRIGGER_PX);
}
