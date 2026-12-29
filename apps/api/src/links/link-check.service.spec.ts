import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LinkCheckService, looksMissing } from './link-check.service.js';

function page(status: number, html = '<html><head><title>Perfil</title></head><body>ola</body></html>') {
  return { status, ok: status >= 200 && status < 300, body: null, text: async () => html };
}

describe('looksMissing', () => {
  it('reconhece marcadores de pagina ausente', () => {
    expect(looksMissing('<h1>Page not found</h1>')).toBe(true);
    expect(looksMissing('<p>Página não encontrada</p>')).toBe(true);
    expect(looksMissing("<p>Sorry, this page isn't available.</p>")).toBe(true);
    expect(looksMissing('<p>Esta conta não existe</p>')).toBe(true);
  });

  it('usa noindex junto com titulo de erro', () => {
    const html = '<head><meta name="robots" content="noindex, nofollow"><title>404 | Erro</title></head>';
    expect(looksMissing(html)).toBe(true);
    expect(looksMissing('<head><meta name="robots" content="noindex"><title>Fulano</title></head>')).toBe(false);
  });

  it('nao acusa pagina normal', () => {
    expect(looksMissing('<html><head><title>Fulano (@fulano)</title></head><body>posts</body></html>')).toBe(false);
    expect(looksMissing('')).toBe(false);
  });
});

describe('LinkCheckService', () => {
  let profiles: { fetch: ReturnType<typeof vi.fn> };
  let checks: LinkCheckService;
  let doFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    profiles = {
      fetch: vi.fn().mockResolvedValue({ displayName: 'Fulano da Silva', avatarUrl: 'https://cdn.exemplo/a.jpg' }),
    };
    checks = new LinkCheckService(profiles as never);
    doFetch = vi.fn();
    vi.stubGlobal('fetch', doFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('devolve NOT_FOUND para handle invalido sem ir na rede', async () => {
    const result = await checks.check({ platform: 'INSTAGRAM', handle: 'nome com espaco!' });
    expect(result).toEqual({
      exists: false,
      status: 'NOT_FOUND',
      url: null,
      handle: null,
      displayName: null,
      avatarUrl: null,
    });
    expect(doFetch).not.toHaveBeenCalled();
  });

  it('devolve NOT_FOUND quando a pagina responde 404', async () => {
    doFetch.mockResolvedValue(page(404, 'nada aqui'));
    const result = await checks.check({ platform: 'INSTAGRAM', handle: 'fulano' });
    expect(result.status).toBe('NOT_FOUND');
    expect(result.exists).toBe(false);
    expect(result.url).toBe('https://instagram.com/fulano');
    expect(result.handle).toBe('fulano');
    expect(profiles.fetch).not.toHaveBeenCalled();
  });

  it('devolve NOT_FOUND para soft 404 com status 200', async () => {
    doFetch.mockResolvedValue(
      page(200, '<html><head><title>Instagram</title></head><body><h2>Página não encontrada</h2></body></html>'),
    );
    const result = await checks.check({ platform: 'INSTAGRAM', handle: 'fantasma' });
    expect(result.status).toBe('NOT_FOUND');
    expect(result.exists).toBe(false);
    expect(profiles.fetch).not.toHaveBeenCalled();
  });

  it('devolve FOUND com o nome vindo do perfil social', async () => {
    doFetch.mockResolvedValue(page(200));
    const result = await checks.check({ platform: 'INSTAGRAM', handle: '@fulano' });
    expect(result).toEqual({
      exists: true,
      status: 'FOUND',
      url: 'https://instagram.com/fulano',
      handle: 'fulano',
      displayName: 'Fulano da Silva',
      avatarUrl: 'https://cdn.exemplo/a.jpg',
    });
    expect(profiles.fetch).toHaveBeenCalledWith('INSTAGRAM', 'https://instagram.com/fulano', 'fulano');
  });

  it('sobrevive a falha do perfil social e ainda da FOUND', async () => {
    doFetch.mockResolvedValue(page(200));
    profiles.fetch.mockRejectedValue(new Error('rede caiu'));
    const result = await checks.check({ platform: 'GITHUB', handle: 'fulano' });
    expect(result.status).toBe('FOUND');
    expect(result.displayName).toBeNull();
    expect(result.avatarUrl).toBeNull();
  });

  it('devolve UNREACHABLE quando a requisicao falha ou expira', async () => {
    doFetch.mockRejectedValue(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }));
    const result = await checks.check({ platform: 'TIKTOK', handle: 'fulano' });
    expect(result.status).toBe('UNREACHABLE');
    expect(result.exists).toBe(false);
    expect(result.url).toBe('https://www.tiktok.com/@fulano');
  });

  it('devolve UNREACHABLE quando a plataforma bloqueia a verificacao', async () => {
    doFetch.mockResolvedValue(page(429, 'calma'));
    const result = await checks.check({ platform: 'X', handle: 'fulano' });
    expect(result.status).toBe('UNREACHABLE');
    expect(result.exists).toBe(false);
  });

  it('aceita EMAIL sem fazer requisicao nenhuma', async () => {
    const result = await checks.check({ platform: 'EMAIL', handle: 'eu@exemplo.com' });
    expect(result).toEqual({
      exists: true,
      status: 'FOUND',
      url: 'mailto:eu@exemplo.com',
      handle: 'eu@exemplo.com',
      displayName: null,
      avatarUrl: null,
    });
    expect(doFetch).not.toHaveBeenCalled();
    expect(profiles.fetch).not.toHaveBeenCalled();
  });

  it('aceita WHATSAPP valido sem verificar na rede', async () => {
    const result = await checks.check({ platform: 'WHATSAPP', handle: '+5511999998888' });
    expect(result.status).toBe('FOUND');
    expect(result.url).toBe('https://wa.me/5511999998888');
    expect(doFetch).not.toHaveBeenCalled();
  });

  it('sonda site avulso informado por url', async () => {
    doFetch.mockResolvedValue(page(200, '<title>Studio Aurora</title>'));
    const result = await checks.check({ platform: 'WEBSITE', url: 'https://studioaurora.com.br' });
    expect(result.status).toBe('FOUND');
    expect(result.exists).toBe(true);
    expect(doFetch).toHaveBeenCalledTimes(1);
  });

  it('recusa site avulso que responde 404', async () => {
    doFetch.mockResolvedValue(page(404, 'nada aqui'));
    const result = await checks.check({ platform: 'WEBSITE', url: 'https://studioaurora.com.br/zzz' });
    expect(result.status).toBe('NOT_FOUND');
    expect(result.exists).toBe(false);
  });
});
