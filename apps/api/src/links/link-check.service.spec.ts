import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LinkCheckService, looksMissing } from './link-check.service.js';

const verifiable = vi.fn((_platform: string) => true);

vi.mock('./platforms.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./platforms.js')>();
  const extras: Record<string, (handle: string) => string> = {
    REDDIT: (handle) => `https://www.reddit.com/user/${handle}`,
    BLUESKY: (handle) => `https://bsky.app/profile/${handle}`,
    SNAPCHAT: (handle) => `https://www.snapchat.com/add/${handle}`,
    ONLYFANS: (handle) => `https://onlyfans.com/${handle}`,
    FANSLY: (handle) => `https://fansly.com/${handle}`,
  };
  const known = actual.PLATFORMS as unknown as Record<string, unknown>;
  return {
    ...actual,
    isVerifiable: (platform: string) => verifiable(platform),
    resolveLink: (platform: string, input: { url?: string; handle?: string }) => {
      if (known[platform]) return actual.resolveLink(platform as never, input);
      const handle = input.handle?.trim().replace(/^@/, '') || null;
      if (input.url?.trim()) return { url: input.url.trim(), handle };
      const build = extras[platform];
      if (!handle || !build) throw new Error(`Sem suporte para ${platform}`);
      if (!/^[A-Za-z0-9._-]{1,64}$/.test(handle)) throw new Error('Handle invalido');
      return { url: build(handle), handle };
    },
  };
});

function page(status: number, html = '<html><head><title>Perfil</title></head><body>ola</body></html>') {
  return { status, ok: status >= 200 && status < 300, body: null, text: async () => html };
}

function api(status: number, payload: unknown) {
  return { status, ok: status >= 200 && status < 300, body: null, text: async () => JSON.stringify(payload) };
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

  it('reconhece html real de perfil inexistente em tres idiomas', () => {
    expect(
      looksMissing(
        '<html><head><title>Instagram</title></head><body><h2>Sorry, this page isn&#39;t available.</h2></body></html>',
      ),
    ).toBe(true);
    expect(
      looksMissing('<html><head><title>Perfil</title></head><body><div>This account doesn’t exist</div></body></html>'),
    ).toBe(true);
    expect(
      looksMissing('<html><head><title>Perfil</title></head><body><h1>No se encontró la página</h1></body></html>'),
    ).toBe(true);
    expect(
      looksMissing('<html><head><title>Loja</title></head><body><p>Não foi possível encontrar este perfil</p></body></html>'),
    ).toBe(true);
    expect(
      looksMissing('<html><head><title>Vídeo</title></head><body><p>deleted or does not exist</p></body></html>'),
    ).toBe(true);
  });

  it('reconhece erro declarado no title e no og:title', () => {
    expect(looksMissing('<html><head><title>404 | Behance</title></head><body>oi</body></html>')).toBe(true);
    expect(
      looksMissing('<html><head><meta property="og:title" content="Not Found"><title>Fansly</title></head></html>'),
    ).toBe(true);
    expect(
      looksMissing('<html><head><meta content="Página não encontrada" property="og:title"><title>X</title></head></html>'),
    ).toBe(true);
  });

  it('nao acusa pagina legitima que apenas menciona erro ou not found', () => {
    const comScript =
      '<html><head><title>Studio Aurora</title></head><body><script>window.onerror=function(e){console.log("error: fetch failed",e)}</script><p>Bem-vindo ao estudio</p></body></html>';
    expect(looksMissing(comScript)).toBe(false);

    const comResenha =
      '<html><head><title>Loja Aurora | Tenis</title><meta property="og:title" content="Loja Aurora"></head><body><p class="review">This model was not found in any other store, so I bought it here.</p></body></html>';
    expect(looksMissing(comResenha)).toBe(false);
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
    verifiable.mockReset();
    verifiable.mockReturnValue(true);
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

  it('devolve NOT_FOUND quando a plataforma responde 404', async () => {
    doFetch.mockResolvedValue(page(404, 'nada aqui'));
    const result = await checks.check({ platform: 'INSTAGRAM', handle: 'fulano' });
    expect(result.status).toBe('NOT_FOUND');
    expect(result.exists).toBe(false);
    expect(result.url).toBe('https://instagram.com/fulano');
    expect(result.handle).toBe('fulano');
    expect(profiles.fetch).not.toHaveBeenCalled();
  });

  it('devolve NOT_FOUND para soft 404 com status 200 no fallback html', async () => {
    doFetch.mockResolvedValue(
      page(200, '<html><head><title>Pinterest</title></head><body><h2>Página não encontrada</h2></body></html>'),
    );
    const result = await checks.check({ platform: 'PINTEREST', handle: 'fantasma' });
    expect(result.status).toBe('NOT_FOUND');
    expect(result.exists).toBe(false);
    expect(profiles.fetch).not.toHaveBeenCalled();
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

  it('nao vai na rede quando a plataforma esta marcada como sem verificacao', async () => {
    verifiable.mockReturnValue(false);
    const result = await checks.check({ platform: 'PINTEREST', handle: 'alguem' });
    expect(result.status).toBe('FOUND');
    expect(result.exists).toBe(true);
    expect(result.url).toBe('https://pinterest.com/alguem');
    expect(doFetch).not.toHaveBeenCalled();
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

  it('usa o oembed do TikTok e reprova 400', async () => {
    doFetch.mockResolvedValue(api(400, { message: 'Something went wrong', code: 400 }));
    const result = await checks.check({ platform: 'TIKTOK', handle: 'fantasma' });
    expect(result.status).toBe('NOT_FOUND');
    expect(String(doFetch.mock.calls[0]?.[0])).toContain('https://www.tiktok.com/oembed?url=');
    expect(doFetch).toHaveBeenCalledTimes(1);
  });

  it('aceita TikTok quando o oembed devolve 200 com json valido', async () => {
    doFetch.mockResolvedValue(api(200, { title: "TikTok's Creator Profile", author_name: 'TikTok' }));
    const result = await checks.check({ platform: 'TIKTOK', handle: 'tiktok' });
    expect(result.status).toBe('FOUND');
    expect(result.exists).toBe(true);
    expect(result.displayName).toBe('TikTok');
    expect(profiles.fetch).not.toHaveBeenCalled();
  });

  it('reprova video do YouTube quando o oembed devolve 404', async () => {
    doFetch.mockResolvedValue(page(404, 'Not Found'));
    const result = await checks.check({ platform: 'YOUTUBE', url: 'https://www.youtube.com/watch?v=zzzzzzzzzzz' });
    expect(result.status).toBe('NOT_FOUND');
    expect(String(doFetch.mock.calls[0]?.[0])).toContain('https://www.youtube.com/oembed?url=');
  });

  it('reprova canal do YouTube que responde 404 na pagina', async () => {
    doFetch.mockResolvedValue(page(404, 'Not Found'));
    const result = await checks.check({ platform: 'YOUTUBE', handle: 'fantasma' });
    expect(result.status).toBe('NOT_FOUND');
    expect(String(doFetch.mock.calls[0]?.[0])).toBe('https://www.youtube.com/@fantasma');
  });

  it('reprova X quando o publish.twitter devolve 404', async () => {
    doFetch.mockResolvedValue(page(404, '<html><title>X / ?</title></html>'));
    const result = await checks.check({ platform: 'X', handle: 'fantasma' });
    expect(result.status).toBe('NOT_FOUND');
    expect(String(doFetch.mock.calls[0]?.[0])).toContain('https://publish.twitter.com/oembed?url=');
    expect(String(doFetch.mock.calls[0]?.[0])).toContain('twitter.com%2Ffantasma');
  });

  it('aceita X quando o publish.twitter devolve 200', async () => {
    doFetch.mockResolvedValue(api(200, { url: 'https://x.com/jack', html: '<a>Posts by jack</a>' }));
    const result = await checks.check({ platform: 'X', handle: 'jack' });
    expect(result.status).toBe('FOUND');
    expect(result.displayName).toBeNull();
  });

  it('reprova GitHub quando a api devolve 404', async () => {
    doFetch.mockResolvedValue(api(404, { message: 'Not Found' }));
    const result = await checks.check({ platform: 'GITHUB', handle: 'fantasma' });
    expect(result.status).toBe('NOT_FOUND');
    expect(String(doFetch.mock.calls[0]?.[0])).toBe('https://api.github.com/users/fantasma');
  });

  it('aceita GitHub e aproveita name e avatar_url da propria resposta', async () => {
    doFetch.mockResolvedValue(
      api(200, { login: 'torvalds', name: 'Linus Torvalds', avatar_url: 'https://avatars.githubusercontent.com/u/1' }),
    );
    const result = await checks.check({ platform: 'GITHUB', handle: 'torvalds' });
    expect(result).toEqual({
      exists: true,
      status: 'FOUND',
      url: 'https://github.com/torvalds',
      handle: 'torvalds',
      displayName: 'Linus Torvalds',
      avatarUrl: 'https://avatars.githubusercontent.com/u/1',
    });
  });

  it('nao chama o SocialProfileService na estrategia json', async () => {
    doFetch.mockResolvedValue(api(200, { login: 'torvalds', name: 'Linus Torvalds' }));
    const result = await checks.check({ platform: 'GITHUB', handle: 'torvalds' });
    expect(result.status).toBe('FOUND');
    expect(profiles.fetch).not.toHaveBeenCalled();
    expect(doFetch).toHaveBeenCalledTimes(1);
  });

  it('devolve UNREACHABLE quando o GitHub bloqueia por rate limit', async () => {
    doFetch.mockResolvedValue(api(403, { message: 'API rate limit exceeded' }));
    const result = await checks.check({ platform: 'GITHUB', handle: 'torvalds' });
    expect(result.status).toBe('UNREACHABLE');
    expect(result.exists).toBe(false);
  });

  it('reprova subreddit quando o about.json devolve 404', async () => {
    doFetch.mockResolvedValue(api(404, { error: 404, message: 'Not Found' }));
    const result = await checks.check({ platform: 'REDDIT', url: 'https://www.reddit.com/r/fantasma' });
    expect(result.status).toBe('NOT_FOUND');
    expect(String(doFetch.mock.calls[0]?.[0])).toBe('https://www.reddit.com/r/fantasma/about.json');
  });

  it('reprova usuario do reddit quando o payload traz error 404', async () => {
    doFetch.mockResolvedValue(api(200, { error: 404 }));
    const result = await checks.check({ platform: 'REDDIT', url: 'https://www.reddit.com/user/fantasma' });
    expect(result.status).toBe('NOT_FOUND');
    expect(String(doFetch.mock.calls[0]?.[0])).toBe('https://www.reddit.com/user/fantasma/about.json');
  });

  it('reprova Bluesky quando o resolveHandle devolve 400', async () => {
    doFetch.mockResolvedValue(api(400, { error: 'InvalidRequest', message: 'Unable to resolve handle' }));
    const result = await checks.check({ platform: 'BLUESKY', url: 'https://bsky.app/profile/fantasma.bsky.social' });
    expect(result.status).toBe('NOT_FOUND');
    expect(String(doFetch.mock.calls[0]?.[0])).toContain(
      'https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=fantasma.bsky.social',
    );
  });

  it('aceita Bluesky quando o resolveHandle devolve did', async () => {
    doFetch.mockResolvedValue(api(200, { did: 'did:plc:z72i7hdynmk6r22z27h6tvur' }));
    const result = await checks.check({ platform: 'BLUESKY', url: 'https://bsky.app/profile/bsky.app' });
    expect(result.status).toBe('FOUND');
    expect(result.exists).toBe(true);
  });

  it('reprova Instagram quando o web_profile_info devolve 404', async () => {
    doFetch.mockResolvedValue(api(404, { message: 'Not Found' }));
    const result = await checks.check({ platform: 'INSTAGRAM', handle: 'fantasma' });
    expect(result.status).toBe('NOT_FOUND');
    expect(String(doFetch.mock.calls[0]?.[0])).toBe(
      'https://i.instagram.com/api/v1/users/web_profile_info/?username=fantasma',
    );
    expect(profiles.fetch).not.toHaveBeenCalled();
  });

  it('reprova Instagram quando o payload vem sem data.user', async () => {
    doFetch.mockResolvedValue(api(200, { data: { user: null }, status: 'ok' }));
    const result = await checks.check({ platform: 'INSTAGRAM', handle: 'fantasma' });
    expect(result.status).toBe('NOT_FOUND');
    expect(result.exists).toBe(false);
  });

  it('aceita Instagram e aproveita full_name e foto da propria resposta', async () => {
    doFetch.mockResolvedValue(
      api(200, {
        data: {
          user: {
            username: 'fulano',
            full_name: 'Fulano da Silva',
            profile_pic_url_hd: 'https://cdn.instagram.com/fulano.jpg',
          },
        },
      }),
    );
    const result = await checks.check({ platform: 'INSTAGRAM', handle: '@fulano' });
    expect(result).toEqual({
      exists: true,
      status: 'FOUND',
      url: 'https://instagram.com/fulano',
      handle: 'fulano',
      displayName: 'Fulano da Silva',
      avatarUrl: 'https://cdn.instagram.com/fulano.jpg',
    });
    expect(profiles.fetch).not.toHaveBeenCalled();
    expect(doFetch).toHaveBeenCalledTimes(1);
  });

  it('reprova Telegram sem tgme_page_title', async () => {
    doFetch.mockResolvedValue(page(200, '<html><head><title>Telegram</title></head><body><div class="tgme_page">baixe o app</div></body></html>'));
    const result = await checks.check({ platform: 'TELEGRAM', handle: 'fantasma' });
    expect(result.status).toBe('NOT_FOUND');
    expect(result.exists).toBe(false);
    expect(String(doFetch.mock.calls[0]?.[0])).toBe('https://t.me/fantasma');
  });

  it('aceita Telegram com tgme_page_title', async () => {
    doFetch.mockResolvedValue(
      page(200, '<html><body><div class="tgme_page_title"><span>Telegram</span></div></body></html>'),
    );
    const result = await checks.check({ platform: 'TELEGRAM', handle: 'telegram' });
    expect(result.status).toBe('FOUND');
    expect(result.exists).toBe(true);
  });

  it('devolve UNREACHABLE quando o LinkedIn responde 999', async () => {
    doFetch.mockResolvedValue(page(999, ''));
    const result = await checks.check({ platform: 'LINKEDIN', handle: 'fulano' });
    expect(result.status).toBe('UNREACHABLE');
    expect(result.exists).toBe(false);
  });

  it('devolve FOUND sem nome quando o fallback html nao traz dados do perfil', async () => {
    doFetch.mockResolvedValue(page(200, '<html><head><title>Fulano no OnlyFans</title></head><body>ok</body></html>'));
    const result = await checks.check({ platform: 'ONLYFANS', handle: 'fulano' });
    expect(result.status).toBe('FOUND');
    expect(result.displayName).toBeNull();
    expect(result.avatarUrl).toBeNull();
    expect(profiles.fetch).not.toHaveBeenCalled();
  });
});
