import { describe, expect, it } from 'vitest';
import type { Platform } from '../generated/prisma/enums.js';
import { PLATFORMS, acceptsHandle, isAdultPlatform, resolveLink } from './platforms.js';

const REAL_URLS: Array<[Platform, string, string]> = [
  ['INSTAGRAM', 'https://www.instagram.com/kberror/', 'https://www.instagram.com/kberror/'],
  ['TIKTOK', 'https://www.tiktok.com/@mrbeast', 'https://www.tiktok.com/@mrbeast'],
  ['YOUTUBE', 'https://www.youtube.com/@MrBeast', 'https://www.youtube.com/@MrBeast'],
  ['X', 'https://x.com/SnowiiTS', 'https://x.com/SnowiiTS'],
  ['LINKEDIN', 'https://www.linkedin.com/in/williamhgates/', 'https://www.linkedin.com/in/williamhgates/'],
  ['GITHUB', 'https://github.com/luishdsg', 'https://github.com/luishdsg'],
  ['WHATSAPP', 'https://wa.me/5511999999999', 'https://wa.me/5511999999999'],
  ['TELEGRAM', 'https://t.me/seu_usuario', 'https://t.me/seu_usuario'],
  ['FACEBOOK', 'https://web.facebook.com/luis.hdsg/', 'https://web.facebook.com/luis.hdsg/'],
  ['THREADS', 'https://www.threads.com/@kberror', 'https://www.threads.com/@kberror'],
  ['PINTEREST', 'https://pinterest.com/Chicavirabrikin/', 'https://pinterest.com/Chicavirabrikin/'],
  ['SPOTIFY', 'https://open.spotify.com/artist/0du5cEVh5yTK9QJze8zA0C', 'https://open.spotify.com/artist/0du5cEVh5yTK9QJze8zA0C'],
  ['TWITCH', 'https://www.twitch.tv/cellbit', 'https://www.twitch.tv/cellbit'],
  ['DISCORD', 'https://discord.gg/seu-convite', 'https://discord.gg/seu-convite'],
  ['BEHANCE', 'https://www.behance.net/louisslane', 'https://www.behance.net/louisslane'],
  ['DRIBBBLE', 'https://dribbble.com/louis-slane', 'https://dribbble.com/louis-slane'],
  ['MEDIUM', 'https://medium.com/@ryanchenkie_40935', 'https://medium.com/@ryanchenkie_40935'],
  ['SUBSTACK', 'https://substack.com/@dieworkwear', 'https://substack.com/@dieworkwear'],
  ['ODYSEE', 'https://odysee.com/@perrywinkle:8', 'https://odysee.com/@perrywinkle:8'],
  ['BLUESKY', 'https://bsky.app/profile/mrbeastyt.bsky.social', 'https://bsky.app/profile/mrbeastyt.bsky.social'],
  ['SNAPCHAT', 'https://www.snapchat.com/@teamsnapchat', 'https://www.snapchat.com/@teamsnapchat'],
  ['REDDIT', 'https://www.reddit.com/r/MrBeast/', 'https://www.reddit.com/r/MrBeast/'],
  ['REDDIT', 'https://reddit.com/r/MrBeast', 'https://reddit.com/r/MrBeast'],
  ['QUORA', 'https://www.quora.com/profile/Mr-Noah-Ayara', 'https://www.quora.com/profile/Mr-Noah-Ayara'],
  ['VIBER', 'https://invite.viber.com/?g2=abc123', 'https://invite.viber.com/?g2=abc123'],
  ['BAIDU_TIEBA', 'https://tieba.baidu.com/home/main?un=seu_usuario', 'https://tieba.baidu.com/home/main?un=seu_usuario'],
  ['LINE', 'https://line.me/seu_id', 'https://line.me/seu_id'],
  ['AMEBA', 'https://www.ameba.jp/profile/ameba/chunta-2011/', 'https://www.ameba.jp/profile/ameba/chunta-2011/'],
  ['ONLYFANS', 'https://onlyfans.com/seu_usuario', 'https://onlyfans.com/seu_usuario'],
  ['PRIVACY', 'https://privacy.com.br/checkout/seu_usuario', 'https://privacy.com.br/checkout/seu_usuario'],
  ['FANSLY', 'https://fansly.com/seu_usuario', 'https://fansly.com/seu_usuario'],
  ['LOYALFANS', 'https://www.loyalfans.com/seu_usuario', 'https://www.loyalfans.com/seu_usuario'],
  ['FANVUE', 'https://www.fanvue.com/seu_usuario', 'https://www.fanvue.com/seu_usuario'],
  ['PORNHUB', 'https://pornhub.com/users/seu_usuario', 'https://pornhub.com/users/seu_usuario'],
  ['XVIDEOS', 'https://www.xvideos.com/profiles/seu_usuario', 'https://www.xvideos.com/profiles/seu_usuario'],
  ['XHAMSTER', 'https://xhamster.com/users/seu_usuario', 'https://xhamster.com/users/seu_usuario'],
  ['WEBSITE', 'https://seusite.com.br', 'https://seusite.com.br/'],
  ['CUSTOM', 'https://exemplo.com/sua-pagina', 'https://exemplo.com/sua-pagina'],
];

const BUILT_URLS: Array<[Platform, string, string]> = [
  ['INSTAGRAM', 'kberror', 'https://instagram.com/kberror'],
  ['TIKTOK', 'mrbeast', 'https://www.tiktok.com/@mrbeast'],
  ['YOUTUBE', 'MrBeast', 'https://www.youtube.com/@MrBeast'],
  ['X', 'SnowiiTS', 'https://x.com/SnowiiTS'],
  ['LINKEDIN', 'williamhgates', 'https://www.linkedin.com/in/williamhgates'],
  ['GITHUB', 'luishdsg', 'https://github.com/luishdsg'],
  ['WHATSAPP', '+5511999999999', 'https://wa.me/5511999999999'],
  ['TELEGRAM', 'seu_usuario', 'https://t.me/seu_usuario'],
  ['FACEBOOK', 'luis.hdsg', 'https://facebook.com/luis.hdsg'],
  ['THREADS', 'kberror', 'https://www.threads.com/@kberror'],
  ['PINTEREST', 'Chicavirabrikin', 'https://pinterest.com/Chicavirabrikin'],
  ['TWITCH', 'cellbit', 'https://www.twitch.tv/cellbit'],
  ['BEHANCE', 'louisslane', 'https://behance.net/louisslane'],
  ['DRIBBBLE', 'louis-slane', 'https://dribbble.com/louis-slane'],
  ['MEDIUM', 'ryanchenkie_40935', 'https://medium.com/@ryanchenkie_40935'],
  ['SUBSTACK', 'dieworkwear', 'https://substack.com/@dieworkwear'],
  ['ODYSEE', 'perrywinkle:8', 'https://odysee.com/@perrywinkle:8'],
  ['BLUESKY', 'mrbeastyt.bsky.social', 'https://bsky.app/profile/mrbeastyt.bsky.social'],
  ['SNAPCHAT', 'teamsnapchat', 'https://www.snapchat.com/@teamsnapchat'],
  ['REDDIT', 'MrBeast', 'https://www.reddit.com/r/MrBeast'],
  ['QUORA', 'Mr-Noah-Ayara', 'https://www.quora.com/profile/Mr-Noah-Ayara'],
  ['AMEBA', 'chunta-2011', 'https://www.ameba.jp/profile/ameba/chunta-2011/'],
  ['ONLYFANS', 'seu_usuario', 'https://onlyfans.com/seu_usuario'],
  ['PRIVACY', 'seu_usuario', 'https://privacy.com.br/checkout/seu_usuario'],
  ['FANSLY', 'seu_usuario', 'https://fansly.com/seu_usuario'],
  ['LOYALFANS', 'seu_usuario', 'https://www.loyalfans.com/seu_usuario'],
  ['FANVUE', 'seu_usuario', 'https://www.fanvue.com/seu_usuario'],
  ['PORNHUB', 'seu_usuario', 'https://pornhub.com/users/seu_usuario'],
  ['XVIDEOS', 'seu_usuario', 'https://www.xvideos.com/profiles/seu_usuario'],
  ['XHAMSTER', 'seu_usuario', 'https://xhamster.com/users/seu_usuario'],
];

const ADULT: Platform[] = ['ONLYFANS', 'PRIVACY', 'FANSLY', 'LOYALFANS', 'FANVUE', 'PORNHUB', 'XVIDEOS', 'XHAMSTER'];

describe('resolveLink com url completa', () => {
  it.each(REAL_URLS)('aceita a url real de %s', (platform, url, expected) => {
    expect(resolveLink(platform, { url }).url).toBe(expected);
  });

  it('aceita o e-mail do dono', () => {
    expect(resolveLink('EMAIL', { url: 'mailto:voce@exemplo.com' })).toEqual({ url: 'mailto:voce@exemplo.com', handle: 'voce@exemplo.com' });
  });
});

describe('resolveLink com handle', () => {
  it.each(BUILT_URLS)('monta a url de %s a partir do handle', (platform, handle, expected) => {
    expect(resolveLink(platform, { handle }).url).toBe(expected);
  });

  it('remove o arroba inicial do handle', () => {
    expect(resolveLink('INSTAGRAM', { handle: '@luis.h' })).toEqual({ url: 'https://instagram.com/luis.h', handle: 'luis.h' });
  });

  it('todo buildUrl gera um host aceito pela propria validacao', () => {
    for (const spec of Object.values(PLATFORMS)) {
      if (!spec.buildUrl) continue;
      const handle = spec.key === 'WHATSAPP' ? '5511999999999' : 'teste';
      expect(() => resolveLink(spec.key, { handle })).not.toThrow();
    }
  });
});

describe('resolveLink recusa entradas invalidas', () => {
  it('recusa handle com espaco', () => {
    expect(() => resolveLink('X', { handle: 'has space' })).toThrow(/Invalid/);
    expect(() => resolveLink('BLUESKY', { handle: 'mr beast.bsky.social' })).toThrow(/Invalid/);
  });

  it('recusa handle com barra', () => {
    expect(() => resolveLink('INSTAGRAM', { handle: 'conta/extra' })).toThrow(/Invalid/);
    expect(() => resolveLink('ONLYFANS', { handle: 'a/b' })).toThrow(/Invalid/);
  });

  it('recusa handle com ponto duplo', () => {
    expect(() => resolveLink('INSTAGRAM', { handle: 'conta..oculta' })).toThrow(/Invalid/);
    expect(() => resolveLink('QUORA', { handle: 'Mr..Noah' })).toThrow(/Invalid/);
    expect(() => resolveLink('ODYSEE', { handle: 'perry..winkle:8' })).toThrow(/Invalid/);
  });

  it('recusa dois pontos fora do odysee', () => {
    expect(() => resolveLink('INSTAGRAM', { handle: 'conta:8' })).toThrow(/Invalid/);
    expect(() => resolveLink('BLUESKY', { handle: 'conta:8' })).toThrow(/Invalid/);
  });

  it('recusa telefone invalido no whatsapp', () => {
    expect(() => resolveLink('WHATSAPP', { handle: 'abc' })).toThrow(/Invalid/);
  });

  it('recusa url de host errado', () => {
    expect(() => resolveLink('TIKTOK', { url: 'https://www.instagram.com/kberror/' })).toThrow(/tiktok\.com/);
    expect(() => resolveLink('INSTAGRAM', { url: 'https://evil.com/x' })).toThrow(/instagram\.com/);
    expect(() => resolveLink('ONLYFANS', { url: 'https://fansly.com/alguem' })).toThrow(/onlyfans\.com/);
  });

  it('exige url nas plataformas que nao montam handle', () => {
    expect(() => resolveLink('SPOTIFY', { handle: 'alguem' })).toThrow(/URL is required/);
    expect(() => resolveLink('VIBER', { handle: 'alguem' })).toThrow(/URL is required/);
    expect(() => resolveLink('WEBSITE', {})).toThrow();
  });
});

describe('helpers de plataforma', () => {
  it('isAdultPlatform marca exatamente as oito redes adultas', () => {
    const marked = (Object.keys(PLATFORMS) as Platform[]).filter((p) => isAdultPlatform(p));
    expect(marked.sort()).toEqual([...ADULT].sort());
    for (const platform of Object.keys(PLATFORMS) as Platform[]) {
      expect(isAdultPlatform(platform)).toBe(ADULT.includes(platform));
    }
  });

  it('acceptsHandle segue o buildUrl e o fullUrlOnly', () => {
    expect(acceptsHandle('INSTAGRAM')).toBe(true);
    expect(acceptsHandle('ODYSEE')).toBe(true);
    expect(acceptsHandle('SPOTIFY')).toBe(false);
    expect(acceptsHandle('DISCORD')).toBe(false);
    expect(acceptsHandle('VIBER')).toBe(false);
    expect(acceptsHandle('BAIDU_TIEBA')).toBe(false);
    expect(acceptsHandle('LINE')).toBe(false);
    expect(acceptsHandle('WEBSITE')).toBe(false);
  });

  it('toda plataforma tem example', () => {
    for (const spec of Object.values(PLATFORMS)) {
      expect(spec.example, spec.key).toBeTruthy();
    }
  });
});
