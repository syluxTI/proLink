import type { NavigationError } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { isStaleChunk, recoverFromStaleChunk, shouldReload } from './stale-chunk';

function fakeView() {
  const store = new Map<string, string>();
  const assign = vi.fn();
  const view = {
    sessionStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) },
    location: { assign },
  } as unknown as Window;
  return { view, assign };
}

const failure = (error: unknown, url = '/painel/campanhas') => ({ error, url }) as NavigationError;

describe('página antiga depois de uma publicação', () => {
  it('reconhece a falha ao baixar o arquivo de uma tela', () => {
    expect(isStaleChunk(new TypeError('Failed to fetch dynamically imported module: https://x/chunk-ABC.js'))).toBe(true);
    expect(isStaleChunk(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isStaleChunk(new Error('Cannot read properties of undefined'))).toBe(false);
  });

  it('recarrega direto no destino do link', () => {
    const { view, assign } = fakeView();
    recoverFromStaleChunk(failure(new TypeError('Failed to fetch dynamically imported module: x')), view);
    expect(assign).toHaveBeenCalledWith('/painel/campanhas');
  });

  it('não entra em laço se a mesma tela falhar de novo em seguida', () => {
    const { view, assign } = fakeView();
    const error = new TypeError('Failed to fetch dynamically imported module: x');
    recoverFromStaleChunk(failure(error), view);
    recoverFromStaleChunk(failure(error), view);
    expect(assign).toHaveBeenCalledTimes(1);
    expect(shouldReload('/painel/assinatura', `/painel/campanhas|${Date.now()}`, Date.now())).toBe(true);
  });

  it('ignora erros de navegação de outra natureza', () => {
    const { view, assign } = fakeView();
    recoverFromStaleChunk(failure(new Error('guard exploded')), view);
    expect(assign).not.toHaveBeenCalled();
  });
});
