import type { NavigationError } from '@angular/router';

const CHUNK_FAILURE =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk [\w-]+ failed|is not a valid JavaScript MIME type/i;
const MARK_KEY = 'lg-stale-chunk';
const RETRY_GAP_MS = 15_000;

export function isStaleChunk(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? '');
  return CHUNK_FAILURE.test(message);
}

export function shouldReload(url: string, mark: string | null, now: number): boolean {
  if (!mark) return true;
  const cut = mark.lastIndexOf('|');
  const at = Number(mark.slice(cut + 1));
  return mark.slice(0, cut) !== url || !(now - at < RETRY_GAP_MS);
}

export function recoverFromStaleChunk(failure: NavigationError, view: Window | null): void {
  if (!view || !isStaleChunk(failure.error)) return;
  let mark: string | null = null;
  try {
    mark = view.sessionStorage.getItem(MARK_KEY);
  } catch {
    mark = null;
  }
  const now = Date.now();
  if (!shouldReload(failure.url, mark, now)) return;
  try {
    view.sessionStorage.setItem(MARK_KEY, `${failure.url}|${now}`);
  } catch {
    /* sem sessionStorage: recarrega mesmo assim, uma vez por navegação */
  }
  view.location.assign(failure.url);
}
