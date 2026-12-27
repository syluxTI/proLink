import { describe, expect, it } from 'vitest';
import type { AppEnv } from '../config/env.js';
import {
  MIN_TRAILER_SCENES,
  TRAILER_DURATION_TARGETS,
  TRAILER_TARGET_MS,
  TrailerScriptSchema,
  normalizeStoredTrailer,
  normalizeTrailerDuration,
  sanitizeMediaUrl,
  sanitizeTrailer,
  trailerTotalMs,
  type TrailerScene,
  type TrailerScript,
} from './trailer.schema.js';
import { MIN_SCENE_MS_BY_MODE, TrailerService, type TrailerContext } from './trailer.service.js';

const PALETTE = ['#101010', '#D62976'];
const AVATAR = 'https://cdn.sylux.app/avatar.jpg';
const COVER = 'https://cdn.sylux.app/cover.jpg';
const AUTO_COVER = 'https://cdn.sylux.app/auto-cover.jpg';
const PREVIEW_IMAGE = 'https://cdn.sylux.app/og.jpg';
const UPLOAD_PATH = '/api/uploads/users/3f2504e0-4f89-11d3-9a0c-0305e82c3301/image/4f2504e0-4f89-11d3-9a0c-0305e82c3302.webp';
const UPLOAD_COVER_PATH = '/api/uploads/users/3f2504e0-4f89-11d3-9a0c-0305e82c3301/image/5f2504e0-4f89-11d3-9a0c-0305e82c3303.webp';

function scene(text: string, durationMs: number, kind: TrailerScene['kind'] = 'statement', extra: Partial<TrailerScene> = {}): TrailerScene {
  return { kind, text, sub: null, items: null, value: null, emoji: null, media: null, mediaFit: null, durationMs, ...extra };
}

function script(scenes: TrailerScene[], mood: TrailerScript['mood'] = 'elegant'): TrailerScript {
  return { mood, palette: PALETTE, headline: 'Luis', tagline: 'Instagram de Luis', scenes, hashtags: [] };
}

function standardLimits(target: (typeof TRAILER_DURATION_TARGETS)[number]) {
  return { target, minSceneMs: MIN_SCENE_MS_BY_MODE.standard };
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
    url: 'https://instagram.com/luis.h',
    preview: null,
    pageText: null,
    notes: 'bastidores, estudos de caso, dicas rápidas, processo',
    mode: 'standard',
    ...overrides,
  };
}

function makeService(): TrailerService {
  return new TrailerService({ claudeModel: 'claude-test', anthropicApiKey: undefined } as unknown as AppEnv);
}

describe('piso de quatro cenas', () => {
  it('completa um roteiro de duas cenas até quatro sem repetir o mesmo texto', () => {
    const result = sanitizeTrailer(
      script([scene('Luis Henrique', 2800, 'title'), scene('Abrir Instagram', 2400, 'cta')]),
      PALETTE,
      standardLimits('nonskippable'),
    );
    expect(result.scenes).toHaveLength(MIN_TRAILER_SCENES);
    expect(new Set(result.scenes.map((s) => s.text)).size).toBe(MIN_TRAILER_SCENES);
    expect(trailerTotalMs(result)).toBe(15000);
  });

  it('mantém quatro cenas quando o alvo é apertado para o piso por cena', () => {
    const four = [scene('abre', 2800, 'title'), scene('meio', 5000), scene('prova', 4000, 'stat'), scene('fecha', 2400, 'cta')];
    const result = sanitizeTrailer(script(four), PALETTE, standardLimits('bumper'));
    expect(result.scenes).toHaveLength(MIN_TRAILER_SCENES);
    expect(trailerTotalMs(result)).toBe(TRAILER_TARGET_MS.bumper);

    const tight = normalizeTrailerDuration(script(four), { target: 'bumper', minSceneMs: 4000 });
    expect(tight.scenes).toHaveLength(MIN_TRAILER_SCENES);
    expect(tight.scenes.map((s) => s.durationMs)).toEqual([1500, 1500, 1500, 1500]);
    expect(trailerTotalMs(tight)).toBe(TRAILER_TARGET_MS.bumper);
  });

  it('nunca entrega menos de quatro cenas nos fallbacks locais', async () => {
    const service = makeService();
    for (const mode of ['standard', 'hype'] as const) {
      for (const target of TRAILER_DURATION_TARGETS) {
        const result = await service.generate(context({ mode, durationTarget: target, notes: null, bio: null, headline: null, handle: null }));
        expect(result.source).toBe('local');
        expect(result.script.scenes.length).toBeGreaterThanOrEqual(MIN_TRAILER_SCENES);
        expect(trailerTotalMs(result.script)).toBe(TRAILER_TARGET_MS[target]);
      }
    }
  });
});

describe('sanitizeMediaUrl', () => {
  it('aceita http e https', () => {
    expect(sanitizeMediaUrl('https://cdn.sylux.app/a.jpg')).toBe('https://cdn.sylux.app/a.jpg');
    expect(sanitizeMediaUrl('http://cdn.sylux.app/a.jpg')).toBe('http://cdn.sylux.app/a.jpg');
    expect(sanitizeMediaUrl('  https://cdn.sylux.app/a.jpg  ')).toBe('https://cdn.sylux.app/a.jpg');
  });

  it('recusa javascript, data e qualquer coisa que não seja URL', () => {
    expect(sanitizeMediaUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeMediaUrl('data:image/png;base64,AAAA')).toBeNull();
    expect(sanitizeMediaUrl('file:///etc/passwd')).toBeNull();
    expect(sanitizeMediaUrl('//cdn.sylux.app/a.jpg')).toBeNull();
    expect(sanitizeMediaUrl('cdn.sylux.app/a.jpg')).toBeNull();
    expect(sanitizeMediaUrl('')).toBeNull();
    expect(sanitizeMediaUrl(null)).toBeNull();
    expect(sanitizeMediaUrl(undefined)).toBeNull();
  });

  it('recusa URL acima de 2048 caracteres', () => {
    const long = `https://cdn.sylux.app/${'a'.repeat(2048)}.jpg`;
    expect(long.length).toBeGreaterThan(2048);
    expect(sanitizeMediaUrl(long)).toBeNull();
  });

  it('aceita os caminhos relativos de upload do proprio produto', () => {
    expect(sanitizeMediaUrl(UPLOAD_PATH)).toBe(UPLOAD_PATH);
    expect(sanitizeMediaUrl(`  ${UPLOAD_PATH}  `)).toBe(UPLOAD_PATH);
    expect(sanitizeMediaUrl('/api/uploads/avatar-11111111-1111-1111-1111-111111111111.webp')).toBe(
      '/api/uploads/avatar-11111111-1111-1111-1111-111111111111.webp',
    );
    expect(sanitizeMediaUrl('/api/uploads/a/../b.webp')).toBe('/api/uploads/b.webp');
  });

  it('recusa caminho que escapa para outra origem', () => {
    expect(sanitizeMediaUrl('/\\attacker.example/px.gif')).toBeNull();
    expect(sanitizeMediaUrl('//attacker.example/px.gif')).toBeNull();
  });

  it('recusa URL com credenciais embutidas', () => {
    expect(sanitizeMediaUrl('https://user:pass@cdn.sylux.app/a.jpg')).toBeNull();
    expect(sanitizeMediaUrl('https://user@cdn.sylux.app/a.jpg')).toBeNull();
  });

  it('normaliza o retorno para a forma canonica', () => {
    expect(sanitizeMediaUrl('https://cdn.sylux.app')).toBe('https://cdn.sylux.app/');
    expect(sanitizeMediaUrl('https://CDN.sylux.app/a.jpg')).toBe('https://cdn.sylux.app/a.jpg');
  });
});

describe('allowlist de media', () => {
  it('zera qualquer URL fora da lista permitida', () => {
    const result = sanitizeTrailer(
      script([
        scene('Luis', 2800, 'title', { media: AVATAR }),
        scene('rastreador', 2400, 'statement', { media: 'https://attacker.example/px.gif' }),
        scene('prova', 2400, 'stat', { media: 'http://169.254.169.254/latest/meta-data' }),
        scene('Abrir', 2400, 'cta', { media: COVER }),
      ]),
      PALETTE,
      { ...standardLimits('nonskippable'), allowedMedia: [AVATAR, COVER] },
    );
    expect(result.scenes.map((s) => s.media)).toEqual([AVATAR, null, null, COVER]);
    expect(result.scenes.map((s) => s.mediaFit)).toEqual(['cover', null, null, 'cover']);
  });

  it('zera tudo quando a lista permitida esta vazia', () => {
    const result = sanitizeTrailer(
      script([
        scene('Luis', 2800, 'title', { media: AVATAR }),
        scene('meio', 2400),
        scene('prova', 2400, 'stat'),
        scene('Abrir', 2400, 'cta', { media: COVER }),
      ]),
      PALETTE,
      { ...standardLimits('nonskippable'), allowedMedia: [] },
    );
    expect(result.scenes.every((s) => s.media === null && s.mediaFit === null)).toBe(true);
  });

  it('aceita o caminho relativo quando ele esta na lista permitida', () => {
    const result = sanitizeTrailer(
      script([
        scene('Luis', 2800, 'title', { media: UPLOAD_PATH }),
        scene('meio', 2400),
        scene('prova', 2400, 'stat'),
        scene('Abrir', 2400, 'cta'),
      ]),
      PALETTE,
      { ...standardLimits('nonskippable'), allowedMedia: [UPLOAD_PATH] },
    );
    expect(result.scenes[0]!.media).toBe(UPLOAD_PATH);
  });

  it('nao filtra nada quando a lista nao e informada', () => {
    const result = sanitizeTrailer(
      script([
        scene('Luis', 2800, 'title', { media: AVATAR }),
        scene('meio', 2400),
        scene('prova', 2400, 'stat'),
        scene('Abrir', 2400, 'cta'),
      ]),
      PALETTE,
      standardLimits('nonskippable'),
    );
    expect(result.scenes[0]!.media).toBe(AVATAR);
  });

  it('preserva a media legitima ao renormalizar um roteiro antigo', () => {
    const stored = sanitizeTrailer(
      script([
        scene('Luis', 2800, 'title', { media: AVATAR }),
        scene('meio', 2400),
        scene('prova', 2400, 'stat', { media: UPLOAD_PATH }),
        scene('Abrir', 2400, 'cta', { media: COVER }),
      ]),
      PALETTE,
      { ...standardLimits('nonskippable'), allowedMedia: [AVATAR, UPLOAD_PATH, COVER] },
    );
    expect(stored.scenes.map((s) => s.media)).toEqual([AVATAR, null, UPLOAD_PATH, COVER]);

    const renormalized = normalizeStoredTrailer(stored);
    expect(renormalized.scenes.map((s) => s.media)).toEqual([AVATAR, null, UPLOAD_PATH, COVER]);
    expect(renormalized.scenes.map((s) => s.mediaFit)).toEqual(stored.scenes.map((s) => s.mediaFit));
  });

  it('ignora media inventada pelo modelo mesmo com imagens disponiveis', () => {
    const result = sanitizeTrailer(
      script([
        scene('Luis', 2800, 'title', { media: 'https://attacker.example/px.gif' }),
        scene('meio', 2400),
        scene('prova', 2400, 'stat'),
        scene('Abrir', 2400, 'cta', { media: AVATAR }),
      ]),
      PALETTE,
      { ...standardLimits('nonskippable'), allowedMedia: [AVATAR, COVER] },
    );
    expect(result.scenes.map((s) => s.media)).toEqual([null, null, null, AVATAR]);
  });
});

describe('posicao do cta apos o preenchimento', () => {
  it('insere os fillers antes do cta quando o roteiro chega com duas cenas', () => {
    const result = sanitizeTrailer(
      script([scene('Luis Henrique', 2800, 'title'), scene('Abrir Instagram', 2400, 'cta')]),
      PALETTE,
      standardLimits('nonskippable'),
    );
    expect(result.scenes).toHaveLength(MIN_TRAILER_SCENES);
    expect(result.scenes.at(-1)!.kind).toBe('cta');
    expect(result.scenes.at(-1)!.text).toBe('Abrir Instagram');
    expect(result.scenes[0]!.kind).toBe('title');
    expect(result.scenes.slice(1, -1).every((s) => s.kind !== 'cta')).toBe(true);
  });

  it('mantem o cta no fim mesmo quando os fillers repetem os textos ja usados', () => {
    const repeated = { ...script([scene('Luis', 2800, 'title'), scene('Luis', 2400, 'cta')]), headline: 'Luis', tagline: 'Luis' };
    const result = sanitizeTrailer(repeated, PALETTE, standardLimits('nonskippable'));
    expect(result.scenes).toHaveLength(MIN_TRAILER_SCENES);
    expect(result.scenes.at(-1)!.kind).toBe('cta');
    expect(result.scenes.at(-1)!.text).toBe('Luis');
  });

  it('deixa o cta no fim quando so ha uma cena de abertura', () => {
    const result = sanitizeTrailer(script([scene('Luis Henrique', 2800, 'title')]), PALETTE, standardLimits('nonskippable'));
    expect(result.scenes).toHaveLength(MIN_TRAILER_SCENES);
    expect(result.scenes.at(-1)!.kind).toBe('cta');
  });
});

describe('media nas cenas', () => {
  it('mantém só as URLs válidas e define o mediaFit', () => {
    const result = sanitizeTrailer(
      script([
        scene('Luis', 2800, 'title', { media: AVATAR }),
        scene('javascript', 2400, 'statement', { media: 'javascript:alert(1)' }),
        scene('data', 2400, 'statement', { media: 'data:image/png;base64,AAAA' }),
        scene('Abrir', 2400, 'cta', { media: COVER, mediaFit: 'contain' }),
      ]),
      PALETTE,
      standardLimits('nonskippable'),
    );
    expect(result.scenes.map((s) => s.media)).toEqual([AVATAR, null, null, COVER]);
    expect(result.scenes.map((s) => s.mediaFit)).toEqual(['cover', null, null, 'contain']);
  });

  it('normaliza um roteiro antigo sem o campo media', () => {
    const legacy = {
      mood: 'elegant',
      palette: PALETTE,
      headline: 'Luis',
      tagline: 'Instagram de Luis',
      hashtags: [],
      scenes: [
        { kind: 'title', text: 'Luis', sub: null, items: null, value: null, emoji: null, durationMs: 2800 },
        { kind: 'statement', text: 'No Instagram', sub: null, items: null, value: null, emoji: null, durationMs: 2400 },
        { kind: 'list', text: 'Por lá você encontra', sub: null, items: ['bastidores'], value: null, emoji: null, durationMs: 3400 },
        { kind: 'cta', text: 'Abrir Instagram', sub: null, items: null, value: null, emoji: null, durationMs: 2400 },
      ],
    };
    const parsed = TrailerScriptSchema.safeParse(legacy);
    expect(parsed.success).toBe(true);
    const data = parsed.data!;
    expect(data.scenes.every((s) => s.media === null && s.mediaFit === null)).toBe(true);

    const stored = normalizeStoredTrailer(data);
    expect(stored.scenes).toHaveLength(4);
    expect(stored.scenes.every((s) => s.media === null)).toBe(true);
    expect(trailerTotalMs(stored)).toBe(15000);

    const sanitized = sanitizeTrailer(data, PALETTE, standardLimits('nonskippable'));
    expect(sanitized.scenes.every((s) => s.media === null && s.mediaFit === null)).toBe(true);
  });

  it('distribui as imagens disponíveis no fallback standard', async () => {
    const result = await makeService().generate(
      context({
        avatarUrl: AVATAR,
        coverUrl: COVER,
        autoCoverUrl: AUTO_COVER,
        preview: { title: 'Perfil', description: 'Bastidores', image: PREVIEW_IMAGE, siteName: null, fetchedAt: new Date().toISOString() },
      }),
    );
    const media = result.script.scenes.map((s) => s.media);
    expect(media[0]).toBe(AVATAR);
    expect(media.at(-1)).toBe(COVER);
    expect(media.filter((url) => url !== null).length).toBeGreaterThanOrEqual(2);
    expect(result.script.scenes.every((s) => (s.media ? s.mediaFit === 'cover' : s.mediaFit === null))).toBe(true);
  });

  it('distribui as imagens disponíveis no fallback hype', async () => {
    const result = await makeService().generate(context({ mode: 'hype', avatarUrl: AVATAR, coverUrl: COVER }));
    expect(result.script.scenes[0]!.media).toBe(AVATAR);
    expect(result.script.scenes.at(-1)!.media).toBe(COVER);
  });

  it('deixa tudo com media null quando não há imagem', async () => {
    const result = await makeService().generate(context({ avatarUrl: null, coverUrl: null, autoCoverUrl: null }));
    expect(result.script.scenes.every((s) => s.media === null && s.mediaFit === null)).toBe(true);
  });

  it('distribui os uploads relativos do storage local', async () => {
    const result = await makeService().generate(context({ avatarUrl: UPLOAD_PATH, coverUrl: UPLOAD_COVER_PATH }));
    expect(result.script.scenes[0]!.media).toBe(UPLOAD_PATH);
    expect(result.script.scenes.at(-1)!.media).toBe(UPLOAD_COVER_PATH);
    expect(result.script.scenes.every((s) => (s.media ? s.mediaFit === 'cover' : s.mediaFit === null))).toBe(true);
  });

  it('ignora imagens inválidas vindas do contexto', async () => {
    const result = await makeService().generate(context({ avatarUrl: 'javascript:alert(1)', coverUrl: 'data:image/png;base64,AAAA' }));
    expect(result.script.scenes.every((s) => s.media === null)).toBe(true);
  });
});
