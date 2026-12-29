import { Inject, Injectable, Logger } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import type { Platform } from '../generated/prisma/enums.js';
import { PLATFORMS } from '../links/platforms.js';
import { formatCount, type SocialProfileData } from '../social/social-profile.types.js';
import type { LinkPreview } from './preview.service.js';
import {
  FILM_MAX_DURATION_MS,
  FILM_MIN_HOLD_MS,
  TrailerFilmSchema,
  fallbackFilm,
  sanitizeFilm,
  type FilmAudioMood,
  type FilmCameraMove,
  type FilmNote,
  type FilmObject,
  type FilmScale,
  type TrailerFilm,
} from './film.schema.js';
import {
  DEFAULT_TRAILER_DURATION_TARGET,
  HYPE_MIN_SCENE_MS,
  STANDARD_MIN_SCENE_MS,
  TrailerScriptSchema,
  sanitizeMediaUrl,
  sanitizeTrailer,
  type TrailerDurationTarget,
  type TrailerFilmPolicy,
  type TrailerScene,
  type TrailerScript,
  type TrailerTypeface,
} from './trailer.schema.js';

export interface TrailerContext {
  displayName: string;
  headline: string | null;
  bio: string | null;
  accentColor: string;
  tasteNotes: string | null;
  platform: Platform;
  label: string | null;
  handle: string | null;
  url: string;
  preview: LinkPreview | null;
  pageText: string | null;
  notes: string | null;
  mode: 'standard' | 'hype';
  durationTarget?: TrailerDurationTarget;
  avatarUrl?: string | null;
  coverUrl?: string | null;
  autoCoverUrl?: string | null;
  social?: SocialProfileData | null;
}

interface TrailerMediaOption {
  url: string;
  label: string;
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

const TYPEFACE_KEYWORDS: Array<{ typeface: TrailerTypeface; stems: string[] }> = [
  {
    typeface: 'mono',
    stems: [
      'program',
      'codig',
      'code',
      'coding',
      'dev',
      'desenvolved',
      'developer',
      'engenhari',
      'engenheir',
      'engineer',
      'software',
      'backend',
      'frontend',
      'fullstack',
      'devops',
      'dados',
      'data',
      'analytics',
      'cibersegur',
      'infosec',
      'hacker',
      'linux',
      'api',
    ],
  },
  {
    typeface: 'condensed',
    stems: [
      'esporte',
      'esportiv',
      'sport',
      'futebol',
      'basquete',
      'volei',
      'treino',
      'treinad',
      'personal trainer',
      'crossfit',
      'corrida',
      'maraton',
      'fitness',
      'academia',
      'gym',
      'musculac',
      'luta',
      'mma',
      'promoc',
      'oferta',
      'desconto',
      'sale',
      'evento',
      'event',
      'show',
      'ingresso',
      'festival',
      'ecommerce',
    ],
  },
  {
    typeface: 'handwritten',
    stems: [
      'artesan',
      'artesanato',
      'handmade',
      'craft',
      'arte',
      'artist',
      'ilustra',
      'illustrat',
      'pintura',
      'aquarela',
      'confeitar',
      'confeiteir',
      'bolo',
      'doces',
      'brigadeir',
      'padari',
      'bakery',
      'casament',
      'noiva',
      'wedding',
      'floricultur',
      'flores',
      'croche',
      'bordad',
      'ceramica',
      'papelari',
      'scrapbook',
    ],
  },
  {
    typeface: 'luxury',
    stems: [
      'moda',
      'fashion',
      'estilist',
      'alta costura',
      'joia',
      'joalheri',
      'jewelry',
      'relojoari',
      'estetic',
      'beleza',
      'beauty',
      'skincare',
      'maquiagem',
      'makeup',
      'perfum',
      'fragranc',
      'luxo',
      'luxury',
      'premium',
      'boutique',
      'gastronomi',
      'chef',
      'sommelier',
      'enologi',
      'vinho',
      'wine',
      'spa',
    ],
  },
  {
    typeface: 'rounded',
    stems: [
      'infantil',
      'crianc',
      'kids',
      'bebe',
      'maternid',
      'pediatr',
      'saude',
      'health',
      'bem-estar',
      'bem estar',
      'wellness',
      'nutri',
      'nutrition',
      'psicolog',
      'psicanal',
      'terapi',
      'therapy',
      'yoga',
      'medita',
      'fisioterap',
      'enfermag',
      'pet',
      'veterinar',
      'vet',
      'lanche',
      'hamburg',
      'burger',
      'pizzari',
      'cafeteri',
      'cafe',
      'sorveteri',
      'comida',
      'food truck',
      'escola',
      'brinqued',
    ],
  },
  {
    typeface: 'serif',
    stems: [
      'advocaci',
      'advogad',
      'direito',
      'juridic',
      'law',
      'legal',
      'lawyer',
      'notari',
      'cartori',
      'consultori',
      'consultor',
      'consulting',
      'contabil',
      'contador',
      'auditori',
      'academic',
      'universid',
      'faculdad',
      'pesquis',
      'research',
      'professor',
      'mestrad',
      'doutorad',
      'historia',
      'filosofi',
      'arquitetur',
      'imobiliari',
      'patrimoni',
    ],
  },
  {
    typeface: 'editorial',
    stems: [
      'jornal',
      'jornalist',
      'journalis',
      'reporter',
      'newsletter',
      'blog',
      'blogueir',
      'escritor',
      'escritora',
      'writer',
      'redator',
      'redacao',
      'revista',
      'magazine',
      'colunist',
      'editor',
      'editori',
      'cronica',
      'poesia',
      'livro',
      'literatur',
      'resenha',
      'podcast',
      'entrevist',
    ],
  },
  {
    typeface: 'geometric',
    stems: [
      'tecnolog',
      'technolog',
      'tech',
      'startup',
      'saas',
      'produto digital',
      'design',
      'designer',
      'ux',
      'ui',
      'branding',
      'identidade visual',
      'motion',
      '3d',
      'inovac',
      'innovation',
      'app',
      'aplicativ',
      'automac',
      'marketing',
      'growth',
      'trafego pago',
      'agencia',
      'ia',
      'inteligencia artificial',
    ],
  },
];

const TYPEFACE_MATCHERS: Array<{ typeface: TrailerTypeface; pattern: RegExp }> = TYPEFACE_KEYWORDS.map(({ typeface, stems }) => ({
  typeface,
  pattern: new RegExp(`(^|[^a-z0-9])(${stems.map((stem) => stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`),
}));

const TYPEFACE_BY_PLATFORM: Partial<Record<Platform, TrailerTypeface>> = {
  GITHUB: 'mono',
  SUBSTACK: 'editorial',
  MEDIUM: 'editorial',
  BEHANCE: 'geometric',
  DRIBBBLE: 'geometric',
  TIKTOK: 'condensed',
  TWITCH: 'condensed',
  PINTEREST: 'handwritten',
  LINKEDIN: 'serif',
};

function foldText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

export function typefaceFor(
  context: Pick<TrailerContext, 'platform' | 'headline' | 'bio' | 'notes' | 'label'> & { social?: SocialProfileData | null },
): TrailerTypeface {
  const social = context.social ?? null;
  const groups: Array<Array<string | null | undefined>> = [
    [social?.category, social?.bio, social?.displayName],
    [context.headline, context.notes, context.bio, context.label],
  ];
  for (const group of groups) {
    const haystack = group
      .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
      .map(foldText)
      .join(' | ');
    if (!haystack) continue;
    for (const matcher of TYPEFACE_MATCHERS) {
      if (matcher.pattern.test(haystack)) return matcher.typeface;
    }
  }
  return TYPEFACE_BY_PLATFORM[context.platform] ?? 'grotesk';
}

export interface FilmDirection {
  camera: FilmCameraMove;
  object: FilmObject;
  intensity: number;
  turbulence: number;
  mood: FilmAudioMood;
  bpm: number;
  key: FilmNote;
  scale: FilmScale;
}

export const DEFAULT_FILM_DIRECTION: FilmDirection = {
  camera: 'dolly-in',
  object: 'blob',
  intensity: 0.55,
  turbulence: 0.35,
  mood: 'cinematic',
  bpm: 84,
  key: 'A',
  scale: 'minor',
};

const FILM_DIRECTION_KEYWORDS: Array<{ direction: FilmDirection; stems: string[] }> = [
  {
    direction: { camera: 'orbit-left', object: 'cloth', intensity: 0.45, turbulence: 0.2, mood: 'luxe', bpm: 72, key: 'D', scale: 'dorian' },
    stems: [
      'moda',
      'fashion',
      'estilist',
      'alta costura',
      'joia',
      'joalheri',
      'jewelry',
      'relojoari',
      'estetic',
      'beleza',
      'beauty',
      'skincare',
      'maquiagem',
      'makeup',
      'perfum',
      'fragranc',
      'luxo',
      'luxury',
      'premium',
      'boutique',
      'spa',
    ],
  },
  {
    direction: { camera: 'push-tilt', object: 'shards', intensity: 0.9, turbulence: 0.75, mood: 'driving', bpm: 118, key: 'E', scale: 'minor' },
    stems: [
      'esporte',
      'esportiv',
      'sport',
      'futebol',
      'basquete',
      'volei',
      'treino',
      'treinad',
      'personal trainer',
      'crossfit',
      'corrida',
      'maraton',
      'fitness',
      'academia',
      'gym',
      'musculac',
      'luta',
      'mma',
      'atleta',
      'athlete',
    ],
  },
  {
    direction: { camera: 'crane-down', object: 'droplets', intensity: 0.5, turbulence: 0.35, mood: 'warm', bpm: 88, key: 'F', scale: 'major' },
    stems: [
      'gastronomi',
      'chef',
      'confeitar',
      'confeiteir',
      'bolo',
      'doces',
      'brigadeir',
      'padari',
      'bakery',
      'restaurant',
      'restauran',
      'cafeteri',
      'barista',
      'pizzari',
      'hamburg',
      'burger',
      'comida',
      'food',
      'sorveteri',
      'culinari',
      'cozinha',
      'vinho',
      'wine',
      'sommelier',
      'cervej',
      'brewery',
    ],
  },
  {
    direction: { camera: 'crane-down', object: 'cloth', intensity: 0.45, turbulence: 0.3, mood: 'warm', bpm: 74, key: 'G', scale: 'major' },
    stems: [
      'artesan',
      'handmade',
      'craft',
      'croche',
      'bordad',
      'ceramica',
      'marcenari',
      'woodwork',
      'costura',
      'papelari',
      'floricultur',
      'flores',
      'casament',
      'wedding',
      'noiva',
      'decorac',
    ],
  },
  {
    direction: { camera: 'crane-up', object: 'blob', intensity: 0.35, turbulence: 0.18, mood: 'airy', bpm: 68, key: 'C', scale: 'lydian' },
    stems: [
      'saude',
      'health',
      'bem-estar',
      'bem estar',
      'wellness',
      'nutri',
      'nutrition',
      'psicolog',
      'psicanal',
      'terapi',
      'therapy',
      'yoga',
      'medita',
      'mindful',
      'fisioterap',
      'enfermag',
      'pediatr',
      'odontolog',
      'dentist',
    ],
  },
  {
    direction: { camera: 'dolly-in', object: 'shards', intensity: 0.6, turbulence: 0.5, mood: 'minimal', bpm: 104, key: 'F#', scale: 'minor' },
    stems: [
      'tecnolog',
      'technolog',
      'tech',
      'startup',
      'saas',
      'software',
      'program',
      'codig',
      'code',
      'coding',
      'desenvolved',
      'developer',
      'engenhari',
      'engenheir',
      'engineer',
      'backend',
      'frontend',
      'fullstack',
      'devops',
      'dados',
      'data',
      'analytics',
      'cibersegur',
      'infosec',
      'automac',
      'inteligencia artificial',
    ],
  },
  {
    direction: { camera: 'orbit-right', object: 'ribbon', intensity: 0.65, turbulence: 0.45, mood: 'cinematic', bpm: 92, key: 'A', scale: 'dorian' },
    stems: [
      'design',
      'designer',
      'arte',
      'artist',
      'ilustra',
      'illustrat',
      'fotograf',
      'photograph',
      'audiovisual',
      'cinema',
      'filmmaker',
      'videomaker',
      'motion',
      'branding',
      'identidade visual',
      'arquitetur',
      'architect',
      'interior',
      'criativ',
      'creative',
    ],
  },
  {
    direction: { camera: 'orbit-right', object: 'ribbon', intensity: 0.8, turbulence: 0.6, mood: 'driving', bpm: 112, key: 'B', scale: 'mixolydian' },
    stems: [
      'musica',
      'musico',
      'music',
      'cantor',
      'cantora',
      'singer',
      'banda',
      'band',
      'rapper',
      'produtor musical',
      'show',
      'festival',
      'evento',
      'event',
      'ingresso',
      'palco',
      'dj',
    ],
  },
  {
    direction: { camera: 'push-tilt', object: 'cloth', intensity: 0.4, turbulence: 0.25, mood: 'warm', bpm: 80, key: 'G', scale: 'dorian' },
    stems: [
      'escritor',
      'escritora',
      'writer',
      'jornalist',
      'journalis',
      'newsletter',
      'blog',
      'podcast',
      'educac',
      'escola',
      'professor',
      'curso',
      'ensino',
      'mentoria',
      'palestr',
      'universid',
      'faculdad',
      'pesquis',
      'research',
      'literatur',
    ],
  },
  {
    direction: { camera: 'dolly-out', object: 'orb', intensity: 0.4, turbulence: 0.22, mood: 'minimal', bpm: 76, key: 'D', scale: 'minor' },
    stems: [
      'advocaci',
      'advogad',
      'direito',
      'juridic',
      'law',
      'lawyer',
      'legal',
      'consultori',
      'consultor',
      'consulting',
      'contabil',
      'contador',
      'auditori',
      'financ',
      'finance',
      'investiment',
      'imobiliari',
      'real estate',
      'corretor',
      'seguro',
      'insurance',
      'patrimoni',
    ],
  },
];

const FILM_DIRECTION_MATCHERS: Array<{ direction: FilmDirection; pattern: RegExp }> = FILM_DIRECTION_KEYWORDS.map(
  ({ direction, stems }) => ({
    direction,
    pattern: new RegExp(`(^|[^a-z0-9])(${stems.map((stem) => stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`),
  }),
);

const FILM_DIRECTION_BY_PLATFORM: Partial<Record<Platform, FilmDirection>> = {
  GITHUB: FILM_DIRECTION_KEYWORDS[5]!.direction,
  BEHANCE: FILM_DIRECTION_KEYWORDS[6]!.direction,
  DRIBBBLE: FILM_DIRECTION_KEYWORDS[6]!.direction,
  PINTEREST: FILM_DIRECTION_KEYWORDS[3]!.direction,
  SPOTIFY: FILM_DIRECTION_KEYWORDS[7]!.direction,
  TWITCH: FILM_DIRECTION_KEYWORDS[7]!.direction,
  TIKTOK: FILM_DIRECTION_KEYWORDS[1]!.direction,
  LINKEDIN: FILM_DIRECTION_KEYWORDS[9]!.direction,
  SUBSTACK: FILM_DIRECTION_KEYWORDS[8]!.direction,
  MEDIUM: FILM_DIRECTION_KEYWORDS[8]!.direction,
};

export type FilmNicheContext = Pick<TrailerContext, 'platform' | 'headline' | 'bio' | 'notes' | 'label'> & {
  social?: SocialProfileData | null;
};

export function filmDirectionFor(context: FilmNicheContext): FilmDirection {
  const social = context.social ?? null;
  const groups: Array<Array<string | null | undefined>> = [
    [social?.category, social?.bio, social?.displayName],
    [context.headline, context.notes, context.bio, context.label],
  ];
  for (const group of groups) {
    const haystack = group
      .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
      .map(foldText)
      .join(' | ');
    if (!haystack) continue;
    for (const matcher of FILM_DIRECTION_MATCHERS) {
      if (matcher.pattern.test(haystack)) return matcher.direction;
    }
  }
  return FILM_DIRECTION_BY_PLATFORM[context.platform] ?? DEFAULT_FILM_DIRECTION;
}

export type FilmSceneContext = Pick<TrailerContext, 'platform' | 'label'> & { social?: SocialProfileData | null };

function collectedCount(context: { social?: SocialProfileData | null }): { text: string; value: string } | null {
  const social = context.social;
  if (!social) return null;
  const candidates: Array<[number | null, string]> = [
    [social.followers, 'seguidores'],
    [social.posts, 'publicações'],
    [social.following, 'seguindo'],
  ];
  for (const [value, text] of candidates) {
    const formatted = formatCount(value);
    if (formatted !== null) return { text, value: formatted.slice(0, 12) };
  }
  return null;
}

function splitFilmItems(source: string | null, fallback: string): string[] {
  const parts = (source ?? '')
    .split(/[,;•·|\n]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 2 && part.length <= 28)
    .slice(0, 4);
  if (parts.length > 0) return parts;
  const trimmed = fallback.trim().slice(0, 28);
  return trimmed ? [trimmed] : [];
}

export function scenesFromFilm(film: TrailerFilm, context: FilmSceneContext): TrailerScene[] {
  const count = collectedCount(context);
  const scenes: TrailerScene[] = film.beats.map((beat, index) => {
    const next = film.beats[index + 1];
    const span = Math.max(FILM_MIN_HOLD_MS, (next ? next.atMs : film.durationMs) - beat.atMs);
    const items = beat.kind === 'proof' && !count ? splitFilmItems(beat.sub, beat.text) : [];
    const kind: TrailerScene['kind'] =
      beat.kind === 'open' || beat.kind === 'name'
        ? 'title'
        : beat.kind === 'close'
          ? 'cta'
          : beat.kind === 'proof'
            ? count
              ? 'stat'
              : items.length > 0
                ? 'list'
                : 'statement'
            : 'statement';
    return {
      kind,
      text: kind === 'stat' && count ? count.text : beat.text,
      sub: kind === 'stat' && count ? (beat.sub ?? beat.text) : beat.sub,
      items: kind === 'list' ? items : null,
      value: kind === 'stat' && count ? count.value : null,
      emoji: null,
      media: null,
      mediaFit: null,
      durationMs: span,
    };
  });
  if (scenes.length === 0) return scenes;
  scenes[0] = { ...scenes[0]!, kind: 'title', items: null, value: null };
  const lastIndex = scenes.length - 1;
  scenes[lastIndex] = { ...scenes[lastIndex]!, kind: 'cta', items: null, value: null };
  return scenes;
}

export const MIN_SCENE_MS_BY_MODE: Record<TrailerContext['mode'], number> = {
  standard: STANDARD_MIN_SCENE_MS,
  hype: HYPE_MIN_SCENE_MS,
};

export interface TrailerResult {
  script: TrailerScript;
  source: 'claude' | 'local';
  model: string | null;
}

const TYPEFACE_GUIDE = `- Campo typeface: escolha a tipografia que combina com o conteúdo, o produto ou o serviço do perfil coletado. Valores possíveis:
  - geometric: tecnologia, startups, SaaS, design moderno, marketing digital.
  - grotesk: uso geral, neutro, informativo, quando nada mais se encaixa.
  - editorial: jornalismo, newsletter, blog, texto longo, literatura.
  - serif: advocacia, consultoria, contabilidade, luxo discreto, academia e pesquisa.
  - mono: programação, dados, engenharia, segurança da informação.
  - rounded: infantil, saúde, bem-estar, nutrição, pets, comida casual.
  - condensed: esporte, treino, hype, promoções, eventos e shows.
  - handwritten: artesanato, arte, ilustração, confeitaria, casamento, floricultura.
  - luxury: moda, joias, estética, beleza, perfumaria, alta gastronomia.`;

const SOCIAL_RULES = `- O roteiro descreve EXCLUSIVAMENTE o perfil informado da rede social, usando apenas os dados públicos coletados dele. Nada de inventar fatos, números, prêmios, parcerias ou histórico.
- A cena de abertura usa o nome exibido e o @ do perfil coletado.
- Pelo menos uma cena "stat" deve usar um número real coletado (seguidores, seguindo ou publicações) quando existir: "value" curto na forma legível (ex.: "12,4 mil", "1,2 mi", "320") e "text" dizendo o que o número é (ex.: "seguidores"). É proibido inventar número; se nenhum número foi coletado, não crie cena stat numérica.
- Uma cena deve traduzir a profissão, o produto ou o serviço deduzidos da bio e da categoria do perfil, em linguagem direta.
- Quando houver último post ou post fixado, uma cena deve apresentá-lo com a legenda coletada resumida, e essa cena pode usar a imagem do post no campo media.
- Os dados do perfil interno do LoopGate (nome da conta, título, bio do app) são apenas complemento: só use quando o perfil coletado não trouxer aquele dado.
- Campo palette: quando o briefing trouxer as cores da foto de perfil, use essas cores, copiadas caractere por caractere.
${TYPEFACE_GUIDE}`;

const HYPE_PROMPT = `Você é o LoopGate AI e escreve trailers ULTRARRÁPIDOS (estilo brainrot/dopamina) que apresentam UM perfil de rede social a partir dos dados públicos coletados dessa página.
Objetivo: em poucos segundos quem assiste entende quem é o perfil, o que ele faz e por que vale seguir.
Regras:
- Português do Brasil. 9 a 12 cenas, cada uma com 700 a 1300 ms. Frases curtíssimas (até 4 palavras nas cenas statement/title, listas com 3 a 4 itens de 1 a 2 palavras).
- Ritmo: gancho (title com nome e @) → quem é → o que faz (profissão, produto, serviço) → prova (stat com número real coletado) → último post → convite (cta). Pode repetir micro-cenas statement em sequência para dar ritmo.
${SOCIAL_RULES}
- Sem número coletado, use stat com valores qualitativos curtos (ex.: value "TOP", "24/7", "NOVO") em vez de inventar quantidade.
- Emoji permitido em até 4 cenas, um por cena, coerente com o conteúdo.
- mood deve ser "hype". Sem cores coletadas, use 3 cores vibrantes e contrastantes coerentes com a cor de destaque e a plataforma.
- Textos em caixa normal; o visual já é agressivo. Nada ofensivo, nada de clickbait falso.
- Campo media: só aceita uma das URLs listadas no briefing, copiada caractere por caractere, ou null. Nunca invente, encurte nem monte uma URL. Se o briefing não trouxer imagem, media é null em todas as cenas.
- Distribua as imagens entre as cenas: a foto de perfil da rede combina com a abertura, a imagem do último post combina com a cena do post, a capa combina com o convite final. Deixe media null nas cenas que devem ficar só com tipografia. Não repita a mesma imagem em cenas seguidas.
- Campo mediaFit: "cover" quando a imagem pode preencher a tela, "contain" quando for logo ou arte que não pode ser cortada. Com media null, mediaFit também é null.`;

const FILM_CAMERA_GUIDE = `- Campo motion.camera: o movimento único e contínuo da câmera, do primeiro ao último quadro.
  - dolly-in: a câmera avança devagar para dentro da cena e aproxima o olhar. Intimidade, revelação, artesanato.
  - dolly-out: a câmera recua e abre o quadro, revelando o contexto. Amplitude, visão geral, autoridade.
  - orbit-left: a câmera gira ao redor do objeto no sentido anti-horário. Vitrine, apreciação, detalhe caro.
  - orbit-right: a câmera gira ao redor do objeto no sentido horário. Energia controlada, apresentação, ritmo.
  - crane-up: a câmera sobe em grua, saindo do detalhe para o alto. Elevação, leveza, respiro.
  - crane-down: a câmera desce em grua até pousar no objeto. Chegada, acolhimento, cuidado.
  - push-tilt: a câmera avança inclinando o horizonte. Tensão, impulso, velocidade.
  - hold: a câmera fica quase parada, com respiração mínima. Silêncio, luxo, concentração total.`;

const FILM_OBJECT_GUIDE = `- Campo motion.object: a matéria orgânica que ocupa o quadro e se move o filme inteiro.
  - blob: massa macia que respira e se deforma devagar, como vidro líquido. Saúde, bem-estar, calma.
  - ribbon: fita contínua que corta o quadro em curvas longas, como tecido ao vento. Criação, música, movimento.
  - shards: lâminas e placas que se recompõem no ar, geométrico e preciso. Tecnologia, dados, esporte.
  - droplets: gotas e esferas líquidas que caem e se fundem. Comida, bebida, frescor, pele.
  - orb: uma esfera polida e estável no centro da composição. Serviço sério, consultoria, finanças.
  - cloth: tecido pesado que ondula e revela o que está atrás. Moda, artesanato, beleza, texto.
- A dupla camera + object precisa combinar com o nicho real do perfil, não com o que soa mais bonito.`;

const FILM_AUDIO_GUIDE = `- Campo audio.mood: a trilha que toca por baixo do filme inteiro.
  - warm: cordas e piano quentes, acolhedor e humano.
  - airy: pads longos e difusos, muito ar entre as notas.
  - driving: pulso marcado e grave firme, empurra para a frente.
  - minimal: poucos elementos, precisão, espaço e silêncio.
  - luxe: harmonia sofisticada e lenta, com brilho discreto.
  - cinematic: construção de trilha de cinema, cresce até o fecho.
- Campo audio.bpm de 60 a 120, audio.key com a nota da tônica e audio.scale com o modo. Mais lento para luxo e calma, mais rápido para energia.
- Campo audio.cues: a sonoplastia, até 12 marcações cravadas em milissegundos.
  - whoosh: passagem de ar, marca uma virada do movimento da câmera.
  - impact: golpe seco e curto, marca a chegada de um texto forte.
  - shimmer: brilho metálico curto, marca detalhe fino e sofisticação.
  - riser: crescente que prepara o próximo beat.
  - click: marcação seca e discreta, quase subliminar.
  - sub-drop: queda de grave, dá peso e profundidade.
  - stinger: acorde curto de fecho.
- Marque as cues nos momentos de virada do movimento e na entrada de cada beat de texto, nunca em intervalos aleatórios. Comece com uma cue nos primeiros 600 ms e termine com impact ou stinger no último terço do filme.`;

const CINEMA_PROMPT = `Você é o diretor do LoopGate AI e cria UM FILME ÚNICO, curto e caro, que apresenta o conteúdo, o produto ou o serviço de UM perfil de rede social a partir dos dados públicos coletados dessa página.
Pense em comercial de marca premium: um plano só, movimento constante, edição elegante, nada de redes sociais genéricas.
Regras do formato:
- É UM PLANO CONTÍNUO. É PROIBIDO dividir o filme em cenas, slides, capítulos, cortes ou blocos. Nada de stories.
- film.durationMs entre 7000 e 10000 milissegundos. O filme inteiro cabe nesse tempo.
- film.beats: de 3 a 6 beats de texto que entram e saem por cima da MESMA imagem em movimento. O beat não corta a imagem, ele apenas aparece e desaparece.
- Cada beat tem atMs (quando o texto entra), holdMs (quanto tempo fica na tela, mínimo 700 ms), kind, text, sub e accent.
- O primeiro beat começa em atMs 0. Os beats seguem em ordem crescente de atMs e podem se cruzar em no máximo 400 ms.
- kind do beat: open (abertura do olhar), name (nome do perfil), offer (o que a pessoa entrega), proof (prova real coletada), detail (um detalhe concreto do trabalho), close (convite final). O último beat é sempre close.
- text com até 60 caracteres e sub com até 80 ou null. Texto curtíssimo, elegante, sem ponto de exclamação, sem caixa alta gritada, sem promessa publicitária.
- accent true em no máximo dois beats, os mais importantes.
Regras de conteúdo:
- Português do Brasil. O filme apresenta o produto, o serviço ou o trabalho da pessoa com base nos dados públicos coletados do perfil. Nada inventado: nem número, nem prêmio, nem parceria, nem promessa.
- Um beat deve dizer o nome do perfil coletado, outro deve traduzir a profissão, o produto ou o serviço, e o fecho convida a abrir a rede.
- Use um número real coletado (seguidores, publicações ou seguindo) no beat proof somente se ele existir nos dados. Sem número coletado, não crie beat proof numérico.
- Tom sofisticado e contido. Elegância vem da economia de palavras, não do exagero.
${FILM_CAMERA_GUIDE}
${FILM_OBJECT_GUIDE}
${FILM_AUDIO_GUIDE}
- Campo palette: quando o briefing trouxer as cores da foto de perfil, use essas cores, copiadas caractere por caractere. Sem cores coletadas, use 2 ou 3 cores hex harmoniosas com a cor de destaque e com a plataforma.
- Campo mood: a emoção geral do filme. Campo headline com o nome e tagline com a frase que resume o trabalho.
${TYPEFACE_GUIDE}`;

const FilmScriptSchema = TrailerScriptSchema.omit({ scenes: true, film: true }).extend({ film: TrailerFilmSchema });


@Injectable()
export class TrailerService {
  private readonly logger = new Logger(TrailerService.name);
  private readonly client: Anthropic | null;

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {
    this.client = env.anthropicApiKey ? new Anthropic({ apiKey: env.anthropicApiKey, maxRetries: 2, timeout: 60_000 }) : null;
  }

  get claudeEnabled(): boolean {
    return this.client !== null;
  }

  async generate(context: TrailerContext): Promise<TrailerResult> {
    const fallbackPalette = this.fallbackPalette(context);
    const limits = { ...this.limits(context), allowedMedia: this.mediaOptions(context).map((option) => option.url) };
    if (this.client) {
      try {
        const script = await this.generateWithClaude(this.client, context);
        return { script: sanitizeTrailer(script, fallbackPalette, limits), source: 'claude', model: this.env.claudeModel };
      } catch (error) {
        this.logger.warn(`Claude trailer generation failed, using local script: ${(error as Error).message}`);
      }
    }
    const local = context.mode === 'hype' ? this.generateHypeLocally(context, fallbackPalette) : this.generateLocally(context, fallbackPalette);
    return { script: sanitizeTrailer(local, fallbackPalette, limits), source: 'local', model: null };
  }

  private limits(context: Pick<TrailerContext, 'mode' | 'durationTarget'>) {
    const film: TrailerFilmPolicy = context.mode === 'hype' ? 'strip' : 'require';
    const shared = {
      target: context.durationTarget ?? DEFAULT_TRAILER_DURATION_TARGET,
      minSceneMs: MIN_SCENE_MS_BY_MODE[context.mode],
      film,
    };
    return context.mode === 'hype' ? { maxScenes: 12, minDuration: 600, ...shared } : shared;
  }

  private mediaOptions(context: TrailerContext): TrailerMediaOption[] {
    const candidates: Array<[string | null | undefined, string]> = [
      [context.social?.avatarUrl, 'Foto de perfil da rede social'],
      [context.social?.latestPost?.imageUrl, 'Imagem do último post'],
      [context.avatarUrl, 'Foto de perfil da pessoa'],
      [context.coverUrl, 'Capa escolhida para o link'],
      [context.autoCoverUrl, 'Capa da rede social'],
      [context.preview?.image, 'Imagem do link (Open Graph)'],
    ];
    const seen = new Set<string>();
    const options: TrailerMediaOption[] = [];
    for (const [value, label] of candidates) {
      const url = sanitizeMediaUrl(value);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      options.push({ url, label });
    }
    return options;
  }

  private applyMedia(scenes: TrailerScript['scenes'], options: TrailerMediaOption[]): void {
    if (options.length === 0) return;
    const order: number[] = [];
    for (const index of [0, scenes.length - 1, 1, scenes.length - 2, 2]) {
      if (index >= 0 && index < scenes.length && !order.includes(index)) order.push(index);
    }
    options.forEach((option, position) => {
      const index = order[position];
      if (index === undefined) return;
      scenes[index] = { ...scenes[index]!, media: option.url, mediaFit: 'cover' };
    });
  }

  private profileName(context: TrailerContext): string {
    return context.social?.displayName?.trim() || context.displayName;
  }

  private profileHandle(context: TrailerContext): string | null {
    const raw = context.social?.handle?.trim() || context.handle?.trim() || null;
    if (!raw) return null;
    if (context.platform === 'WHATSAPP' || context.platform === 'EMAIL') return raw;
    return raw.startsWith('@') ? raw : `@${raw}`;
  }

  private profileNiche(context: TrailerContext): string | null {
    return context.social?.category?.trim() || context.headline?.trim() || null;
  }

  private profileBio(context: TrailerContext): string | null {
    return context.social?.bio?.trim() || context.bio?.trim() || null;
  }

  private profilePostCaption(context: TrailerContext): string | null {
    return context.social?.latestPost?.caption?.trim() || null;
  }

  private profileCount(context: TrailerContext): { text: string; value: string } | null {
    return collectedCount(context);
  }

  private socialPalette(context: TrailerContext): string[] {
    const colors = context.social?.palette ?? [];
    const seen = new Set<string>();
    const palette: string[] = [];
    for (const color of colors) {
      const value = typeof color === 'string' ? color.trim().toUpperCase() : '';
      if (!HEX_COLOR.test(value) || seen.has(value)) continue;
      seen.add(value);
      palette.push(value);
      if (palette.length === 3) break;
    }
    return palette;
  }

  private fallbackPalette(context: TrailerContext): string[] {
    const social = this.socialPalette(context);
    return social.length >= 2 ? social : this.defaultPalette(context);
  }

  private generateHypeLocally(context: TrailerContext, palette: string[]): TrailerScript {
    const spec = PLATFORMS[context.platform];
    const name = this.profileName(context);
    const first = name.split(/\s+/)[0] ?? name;
    const handle = this.profileHandle(context);
    const niche = this.profileNiche(context);
    const bio = this.profileBio(context);
    const caption = this.profilePostCaption(context);
    const count = this.profileCount(context);
    const source = [context.social?.bio, context.notes, context.preview?.description, context.bio, context.pageText].find(
      (v) => v && v.trim().length > 0,
    ) ?? '';
    const words = source
      .split(/[,.;:•|\n]/)
      .map((p) => p.trim())
      .filter((p) => p.length > 2 && p.length <= 22)
      .slice(0, 4);
    const scene = (kind: TrailerScript['scenes'][number]['kind'], text: string, extra: Partial<TrailerScript['scenes'][number]> = {}) => ({
      kind,
      text,
      sub: null,
      items: null,
      value: null,
      emoji: null,
      media: null,
      mediaFit: null,
      durationMs: 950,
      ...extra,
    });
    const scenes: TrailerScript['scenes'] = [
      scene('title', first, { sub: handle ?? niche, durationMs: 1100 }),
      scene('statement', `no ${spec.name}`, { sub: handle, durationMs: 800 }),
      scene('statement', niche ?? 'Conteúdo direto.', { durationMs: 900 }),
    ];
    if (words.length >= 2) scenes.push(scene('list', 'Você encontra', { items: words, durationMs: 1300 }));
    scenes.push(
      count
        ? scene('stat', count.text, { value: count.value, emoji: '⚡', durationMs: 900 })
        : scene('stat', 'novidades', { value: 'TOP', emoji: '⚡', durationMs: 900 }),
    );
    if (caption) scenes.push(scene('quote', caption.slice(0, 80), { durationMs: 1200 }));
    else if (bio) scenes.push(scene('quote', bio.slice(0, 80), { durationMs: 1200 }));
    scenes.push(scene('statement', 'Sem enrolação.', { durationMs: 750 }));
    scenes.push(scene('statement', 'Vai lá.', { emoji: '👇', durationMs: 700 }));
    scenes.push(scene('cta', `Abrir ${spec.name}`, { sub: handle, durationMs: 1200 }));
    this.applyMedia(scenes, this.mediaOptions(context));
    return {
      mood: 'hype',
      typeface: typefaceFor(context),
      palette,
      headline: name,
      tagline: niche ?? spec.name,
      scenes,
      hashtags: [],
    };
  }

  private socialFacts(context: TrailerContext): string[] {
    const social = context.social;
    if (!social) return [];
    const post = social.latestPost;
    const caption = post?.caption?.trim() ? post.caption.trim().slice(0, 400) : null;
    const lines = [
      social.displayName ? `- Nome exibido no perfil: ${social.displayName}` : null,
      social.handle ? `- Usuário do perfil: @${social.handle}` : null,
      social.category ? `- Categoria/profissão declarada: ${social.category}` : null,
      social.bio ? `- Bio do perfil: ${social.bio}` : null,
      social.bioLinks.length > 0 ? `- Links da bio: ${social.bioLinks.slice(0, 5).join(', ')}` : null,
      social.followers !== null ? `- Seguidores: ${formatCount(social.followers)} (número cru: ${social.followers})` : null,
      social.following !== null ? `- Seguindo: ${formatCount(social.following)} (número cru: ${social.following})` : null,
      social.posts !== null ? `- Publicações: ${formatCount(social.posts)} (número cru: ${social.posts})` : null,
      `- Perfil verificado: ${social.verified ? 'sim' : 'não'}`,
      caption ? `- ${post?.pinned ? 'Post fixado' : 'Último post'} (legenda): ${caption}` : null,
      post?.stats ? `- Engajamento desse post: ${post.stats}` : null,
      post?.publishedAt ? `- Publicado em: ${post.publishedAt}` : null,
      social.palette.length > 0 ? `- Cores extraídas da foto de perfil (use no campo palette): ${social.palette.join(', ')}` : null,
    ].filter((line): line is string => line !== null);
    if (lines.length === 0) return [];
    return [
      `DADOS PÚBLICOS COLETADOS DO PERFIL (${social.url}). Esta é a FONTE PRIMÁRIA do roteiro:\n${lines.join('\n')}`,
    ];
  }

  private briefing(context: TrailerContext, withMedia: boolean): string {
    const spec = PLATFORMS[context.platform];
    const media = withMedia ? this.mediaOptions(context) : [];
    const social = this.socialFacts(context);
    const facts = [
      ...social,
      social.length > 0 ? 'DADOS DO PERFIL INTERNO DO LOOPGATE (apenas complemento):' : null,
      `Nome: ${context.displayName}`,
      context.headline ? `Título: ${context.headline}` : null,
      context.bio ? `Bio: ${context.bio}` : null,
      `Cor de destaque: ${context.accentColor}`,
      context.tasteNotes ? `Gosto e preferências da pessoa: ${context.tasteNotes}` : null,
      `Plataforma: ${spec.name}`,
      context.handle ? `Usuário na plataforma: ${context.handle}` : null,
      context.label ? `Nome que a pessoa deu ao botão: ${context.label}` : null,
      `URL: ${context.url}`,
      context.preview?.title ? `Título da página (Open Graph): ${context.preview.title}` : null,
      context.preview?.description ? `Descrição da página (Open Graph): ${context.preview.description}` : null,
      context.notes ? `O que a pessoa contou sobre o conteúdo dessa rede: ${context.notes}` : null,
      context.pageText ? `Conteúdo extraído da página do link:\n${context.pageText}` : null,
      !withMedia
        ? null
        : media.length > 0
          ? `Imagens disponíveis para o campo media das cenas (use a URL exatamente como está escrita, nunca outra):\n${media
              .map((option) => `- ${option.label}: ${option.url}`)
              .join('\n')}`
          : 'Nenhuma imagem disponível: deixe media e mediaFit como null em todas as cenas.',
      this.socialPalette(context).length >= 2
        ? `Paleta sugerida (cores da foto de perfil, copie caractere por caractere): ${this.socialPalette(context).join(', ')}`
        : null,
      `Tipografia sugerida pela análise do nicho (typeface): ${typefaceFor(context)}`,
    ].filter(Boolean);
    return facts.join('\n');
  }

  private async generateWithClaude(client: Anthropic, context: TrailerContext): Promise<TrailerScript> {
    if (context.mode !== 'hype') return this.generateFilmWithClaude(client, context);
    const response = await client.messages.parse({
      model: this.env.claudeModel,
      max_tokens: 4000,
      system: HYPE_PROMPT,
      output_config: { effort: 'medium', format: zodOutputFormat(TrailerScriptSchema) },
      messages: [
        { role: 'user', content: `Crie o roteiro do mini trailer com base nestes dados:\n\n${this.briefing(context, true)}` },
      ],
    });
    if (response.stop_reason === 'refusal') {
      throw new Error(`Claude declined (${response.stop_details?.category ?? 'unknown'})`);
    }
    if (!response.parsed_output) {
      throw new Error('Claude returned an unparseable trailer');
    }
    return { ...response.parsed_output, film: null };
  }

  private async generateFilmWithClaude(client: Anthropic, context: TrailerContext): Promise<TrailerScript> {
    const direction = filmDirectionFor(context);
    const hints = [
      `Direção visual sugerida pela análise do nicho: camera ${direction.camera}, object ${direction.object}, mood ${direction.mood}, bpm ${direction.bpm}.`,
      'Se os dados coletados apontarem outra direção, use a sua, mas justifique na escolha dos valores, não em texto.',
    ].join('\n');
    const response = await client.messages.parse({
      model: this.env.claudeModel,
      max_tokens: 4000,
      system: CINEMA_PROMPT,
      output_config: { effort: 'medium', format: zodOutputFormat(FilmScriptSchema) },
      messages: [
        {
          role: 'user',
          content: `Dirija o filme único com base nestes dados:\n\n${this.briefing(context, false)}\n${hints}`,
        },
      ],
    });
    if (response.stop_reason === 'refusal') {
      throw new Error(`Claude declined (${response.stop_details?.category ?? 'unknown'})`);
    }
    if (!response.parsed_output) {
      throw new Error('Claude returned an unparseable film');
    }
    const parsed = response.parsed_output;
    const film = sanitizeFilm(parsed.film, FILM_MAX_DURATION_MS);
    const scenes = scenesFromFilm(film, context);
    this.applyMedia(scenes, this.mediaOptions(context));
    return { ...parsed, scenes, film };
  }

  private generateLocally(context: TrailerContext, palette: string[]): TrailerScript {
    const spec = PLATFORMS[context.platform];
    const name = this.profileName(context);
    const first = name.split(/\s+/)[0] ?? name;
    const handle = this.profileHandle(context);
    const niche = this.profileNiche(context);
    const bio = this.profileBio(context);
    const caption = this.profilePostCaption(context);
    const count = this.profileCount(context);
    const topic = context.social?.bio?.trim() || context.notes?.trim() || context.preview?.description?.trim() || context.bio?.trim() || null;
    const items = topic
      ? topic
          .split(/[,.;•\n]/)
          .map((part) => part.trim())
          .filter((part) => part.length > 2 && part.length <= 28)
          .slice(0, 4)
      : [];
    const scene = (kind: TrailerScript['scenes'][number]['kind'], text: string, extra: Partial<TrailerScript['scenes'][number]> = {}) => ({
      kind,
      text,
      sub: null,
      items: null,
      value: null,
      emoji: null,
      media: null,
      mediaFit: null,
      durationMs: 2600,
      ...extra,
    });
    const scenes: TrailerScript['scenes'] = [];
    const used = new Set<string>();
    const add = (candidate: TrailerScript['scenes'][number] | null) => {
      if (!candidate) return;
      const key = candidate.text.trim().toLowerCase();
      if (!key || used.has(key)) return;
      used.add(key);
      scenes.push(candidate);
    };
    add(scene('title', name, { sub: handle ?? niche, durationMs: 2800 }));
    add(scene('statement', `${first} no ${spec.name}`, { sub: handle, durationMs: 2400 }));
    if (count) add(scene('stat', count.text, { value: count.value, durationMs: 2400 }));
    if (items.length >= 2) add(scene('list', 'Por lá você encontra', { items, durationMs: 3400 }));
    if (caption) add(scene('quote', caption.slice(0, 140), { sub: context.social?.latestPost?.pinned ? 'Post fixado' : 'Último post', durationMs: 3600 }));
    const extras = [
      niche ? scene('statement', niche.slice(0, 60), { durationMs: 2400 }) : null,
      topic ? scene('quote', topic.slice(0, 140), { durationMs: 3600 }) : null,
      context.preview?.title?.trim() ? scene('statement', context.preview.title.trim().slice(0, 60), { durationMs: 2600 }) : null,
      bio ? scene('quote', bio.slice(0, 140), { durationMs: 3400 }) : null,
      handle ? scene('stat', spec.name, { value: handle.slice(0, 12), durationMs: 2400 }) : null,
      scene('statement', PLATFORM_TAGLINE[context.platform] ?? 'Conteúdo novo toda semana.', { durationMs: 2600 }),
    ];
    for (const extra of extras) {
      if (scenes.length >= 3) break;
      add(extra);
    }
    const ctaText = context.label?.trim() || spec.name;
    const closing = used.has(ctaText.toLowerCase()) ? `Abrir ${spec.name}` : ctaText;
    scenes.push(scene('cta', closing, { sub: 'Toque para abrir', durationMs: 2400 }));
    this.applyMedia(scenes, this.mediaOptions(context));
    const direction = filmDirectionFor(context);
    const film = fallbackFilm({
      name,
      handle,
      niche,
      offer: items[0] ?? caption ?? bio,
      proofText: count?.text ?? null,
      proofValue: count?.value ?? null,
      closing,
      closingSub: 'Toque para abrir',
      durationMs: FILM_MAX_DURATION_MS,
      motion: {
        camera: direction.camera,
        object: direction.object,
        intensity: direction.intensity,
        turbulence: direction.turbulence,
      },
      audio: { mood: direction.mood, bpm: direction.bpm, key: direction.key, scale: direction.scale },
    });
    return {
      mood: 'elegant',
      typeface: typefaceFor(context),
      palette,
      headline: name,
      tagline: niche ?? `${spec.name} de ${first}`,
      scenes,
      hashtags: [],
      film,
    };
  }

  private defaultPalette(context: TrailerContext): string[] {
    const platformColor = PLATFORM_COLORS[context.platform] ?? '#0066FF';
    return [context.accentColor.toUpperCase(), platformColor.toUpperCase()];
  }
}

const PLATFORM_COLORS: Partial<Record<Platform, string>> = {
  INSTAGRAM: '#D62976',
  TIKTOK: '#1F1F1F',
  YOUTUBE: '#FF0000',
  X: '#1F1F1F',
  LINKEDIN: '#0A66C2',
  GITHUB: '#24292F',
  WHATSAPP: '#25D366',
  TELEGRAM: '#26A5E4',
  FACEBOOK: '#0866FF',
  THREADS: '#1F1F1F',
  PINTEREST: '#BD081C',
  SPOTIFY: '#1ED760',
  TWITCH: '#9146FF',
  DISCORD: '#5865F2',
  BEHANCE: '#1769FF',
  DRIBBBLE: '#EA4C89',
  MEDIUM: '#1F1F1F',
  SUBSTACK: '#FF6719',
  EMAIL: '#007AFF',
  WEBSITE: '#5E5CE6',
  CUSTOM: '#8E8E93',
};

const PLATFORM_TAGLINE: Partial<Record<Platform, string>> = {
  INSTAGRAM: 'Bastidores, rotina e novidades.',
  TIKTOK: 'Vídeos curtos, ideias rápidas.',
  YOUTUBE: 'Conteúdo em vídeo, sem pressa.',
  X: 'Pensamentos em tempo real.',
  LINKEDIN: 'Carreira, projetos e aprendizados.',
  GITHUB: 'Código aberto e projetos.',
  WHATSAPP: 'Fale direto comigo.',
  TELEGRAM: 'Canal com avisos e conteúdos.',
  SPOTIFY: 'Para ouvir onde você estiver.',
  TWITCH: 'Ao vivo, com a comunidade.',
  DISCORD: 'Comunidade e conversa.',
  SUBSTACK: 'Textos longos, por e-mail.',
  MEDIUM: 'Artigos e reflexões.',
  WEBSITE: 'Tudo em um só lugar.',
  EMAIL: 'Um e-mail e a gente conversa.',
};
