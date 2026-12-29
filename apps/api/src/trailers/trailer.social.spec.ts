import { describe, expect, it } from 'vitest';
import type { AppEnv } from '../config/env.js';
import { formatCount, type SocialProfileData } from '../social/social-profile.types.js';
import { TRAILER_TARGET_MS, trailerTotalMs } from './trailer.schema.js';
import { TrailerService, type TrailerContext } from './trailer.service.js';

const SOCIAL_AVATAR = 'https://cdn.instagram.invalid/ateliedoce/avatar.jpg';
const SOCIAL_POST_IMAGE = 'https://cdn.instagram.invalid/ateliedoce/post-1.jpg';
const PROFILE_AVATAR = 'https://cdn.sylux.app/avatar.jpg';

function socialProfile(overrides: Partial<SocialProfileData> = {}): SocialProfileData {
  return {
    platform: 'INSTAGRAM',
    url: 'https://instagram.com/ateliedoce',
    handle: 'ateliedoce',
    displayName: 'Ateliê Doce',
    avatarUrl: SOCIAL_AVATAR,
    bio: 'Bolos artesanais sob encomenda, doces finos e kits de festa',
    bioLinks: ['https://wa.me/5511999999999'],
    followers: 12_400,
    following: 318,
    posts: 742,
    category: 'Confeitaria artesanal',
    verified: true,
    latestPost: {
      caption: 'Naked cake de limão siciliano para o casamento de sábado',
      imageUrl: SOCIAL_POST_IMAGE,
      pinned: true,
      publishedAt: '2026-12-20T12:00:00.000Z',
      stats: '1.204 curtidas',
    },
    palette: ['#F2B5C4', '#2E1B1B', '#F7E8D8'],
    source: 'html',
    fetchedAt: '2026-12-29T10:00:00.000Z',
    ...overrides,
  };
}

function context(overrides: Partial<TrailerContext> = {}): TrailerContext {
  return {
    displayName: 'Luis Henrique',
    headline: 'Designer de produto',
    bio: 'Desenho interfaces e escrevo sobre o processo todo dia.',
    accentColor: '#0066ff',
    tasteNotes: null,
    platform: 'INSTAGRAM',
    label: 'Ver no Instagram',
    handle: 'luis.h',
    url: 'https://instagram.com/ateliedoce',
    preview: null,
    pageText: null,
    notes: null,
    mode: 'standard',
    avatarUrl: PROFILE_AVATAR,
    social: null,
    ...overrides,
  };
}

function makeService(): TrailerService {
  return new TrailerService({ claudeModel: 'claude-test', anthropicApiKey: undefined } as unknown as AppEnv);
}

describe('gerador local com perfil social coletado', () => {
  it('abre com o nome coletado e não com o nome do perfil interno', async () => {
    const result = await makeService().generate(context({ social: socialProfile() }));
    expect(result.source).toBe('local');
    expect(result.script.scenes[0]!.text).toBe('Ateliê Doce');
    expect(result.script.scenes[0]!.sub).toBe('@ateliedoce');
    expect(result.script.headline).toBe('Ateliê Doce');
  });

  it('cria uma cena stat com o número real formatado', async () => {
    const result = await makeService().generate(context({ social: socialProfile() }));
    const stat = result.script.scenes.find((s) => s.kind === 'stat');
    expect(stat).toBeDefined();
    expect(stat!.value).toBe(formatCount(12_400));
    expect(stat!.text).toBe('seguidores');
  });

  it('usa publicações quando não há seguidores coletados', async () => {
    const result = await makeService().generate(context({ social: socialProfile({ followers: null }) }));
    const stat = result.script.scenes.find((s) => s.kind === 'stat');
    expect(stat!.text).toBe('publicações');
    expect(stat!.value).toBe(formatCount(742));
  });

  it('não inventa número quando o perfil não trouxe nenhum', async () => {
    const result = await makeService().generate(context({ social: socialProfile({ followers: null, following: null, posts: null }) }));
    const stat = result.script.scenes.find((s) => s.kind === 'stat');
    if (stat) expect(stat.value).not.toMatch(/\d/);
  });

  it('apresenta o post fixado com a legenda coletada', async () => {
    const result = await makeService().generate(context({ social: socialProfile() }));
    const quote = result.script.scenes.find((s) => s.kind === 'quote');
    expect(quote!.text).toContain('Naked cake de limão siciliano');
    expect(quote!.sub).toBe('Post fixado');
  });

  it('leva a foto de perfil da rede e a imagem do post para as cenas', async () => {
    const result = await makeService().generate(context({ social: socialProfile() }));
    const media = result.script.scenes.map((s) => s.media);
    expect(media[0]).toBe(SOCIAL_AVATAR);
    expect(media).toContain(SOCIAL_POST_IMAGE);
    expect(media.indexOf(SOCIAL_AVATAR)).toBeLessThan(media.indexOf(PROFILE_AVATAR));
  });

  it('usa as cores da foto de perfil como paleta', async () => {
    const result = await makeService().generate(context({ social: socialProfile() }));
    expect(result.script.palette).toEqual(['#F2B5C4', '#2E1B1B', '#F7E8D8']);
  });

  it('volta para a paleta padrão quando o perfil não trouxe cores válidas', async () => {
    const result = await makeService().generate(context({ social: socialProfile({ palette: ['laranja'] }) }));
    expect(result.script.palette).toEqual(['#0066FF', '#D62976']);
  });

  it('escolhe o typeface pelo nicho do perfil coletado', async () => {
    const result = await makeService().generate(context({ social: socialProfile() }));
    expect(result.script.typeface).toBe('handwritten');
  });

  it('também usa os dados coletados no modo hype', async () => {
    const result = await makeService().generate(context({ mode: 'hype', social: socialProfile() }));
    expect(result.script.scenes[0]!.text).toBe('Ateliê');
    expect(result.script.scenes.some((s) => s.kind === 'stat' && s.value === formatCount(12_400))).toBe(true);
    expect(result.script.scenes[0]!.media).toBe(SOCIAL_AVATAR);
    expect(result.script.typeface).toBe('handwritten');
  });

  it('mantém a duração alvo com os dados sociais', async () => {
    const result = await makeService().generate(context({ social: socialProfile(), durationTarget: 'ctv' }));
    expect(trailerTotalMs(result.script)).toBe(TRAILER_TARGET_MS.ctv);
  });
});

describe('comportamento preservado sem perfil social', () => {
  it('mantém o nome e o handle do perfil interno quando social é null', async () => {
    const result = await makeService().generate(context({ social: null }));
    expect(result.script.scenes[0]!.text).toBe('Luis Henrique');
    expect(result.script.headline).toBe('Luis Henrique');
    expect(result.script.scenes[0]!.media).toBe(PROFILE_AVATAR);
    expect(result.script.palette).toEqual(['#0066FF', '#D62976']);
    expect(result.script.typeface).toBe('geometric');
  });

  it('não cria cena stat numérica sem dados coletados', async () => {
    const result = await makeService().generate(context({ social: null }));
    const stat = result.script.scenes.find((s) => s.kind === 'stat');
    if (stat) expect(stat.text).not.toBe('seguidores');
  });

  it('funciona quando o contexto nem traz o campo social', async () => {
    const base = context();
    delete base.social;
    const result = await makeService().generate(base);
    expect(result.script.scenes[0]!.text).toBe('Luis Henrique');
    expect(trailerTotalMs(result.script)).toBe(TRAILER_TARGET_MS.nonskippable);
  });
});
