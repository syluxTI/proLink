export const MAX_FILM_CONTEXTS = 2;

export interface WebglSlot {
  readonly id: number;
  readonly priority: number;
  active: boolean;
  onRevoke: (() => void) | null;
}

export type WebglProbe = () => unknown;

const granted: WebglSlot[] = [];
let nextId = 1;

function drop(slot: WebglSlot): void {
  slot.active = false;
  const at = granted.indexOf(slot);
  if (at >= 0) granted.splice(at, 1);
}

function grant(priority: number): WebglSlot {
  const slot: WebglSlot = { id: nextId++, priority, active: true, onRevoke: null };
  granted.push(slot);
  return slot;
}

function weakest(): WebglSlot | null {
  let found: WebglSlot | null = null;
  for (const slot of granted) {
    if (!found || slot.priority < found.priority) found = slot;
  }
  return found;
}

export function requestWebglSlot(priority: number): WebglSlot | null {
  if (granted.length < MAX_FILM_CONTEXTS) return grant(priority);
  const victim = weakest();
  if (!victim || victim.priority >= priority) return null;
  const revoke = victim.onRevoke;
  victim.onRevoke = null;
  drop(victim);
  if (revoke) {
    try {
      revoke();
    } catch {
      void 0;
    }
  }
  return grant(priority);
}

export function releaseWebglSlot(slot: WebglSlot | null | undefined): void {
  if (!slot || !slot.active) return;
  slot.onRevoke = null;
  drop(slot);
}

export function usedWebglSlots(): number {
  return granted.length;
}

export function resetWebglBudget(): void {
  for (const slot of [...granted]) releaseWebglSlot(slot);
  nextId = 1;
}

export function webglSupported(probe?: WebglProbe): boolean {
  try {
    if (probe) return Boolean(probe());
    if (typeof document === 'undefined' || typeof WebGLRenderingContext === 'undefined') return false;
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const context = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!context) return false;
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}
