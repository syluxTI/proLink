import type { TrailerScript } from '../../core/api/trailer.types';
import type { BioData } from '../../shared/bio-screen/bio-screen';

const scene = (kind: TrailerScript['scenes'][number]['kind'], text: string, extra: Partial<TrailerScript['scenes'][number]> = {}) => ({
  kind,
  text,
  sub: null,
  items: null,
  value: null,
  emoji: null,
  durationMs: 2600,
  ...extra,
});

const MARINA_IG: TrailerScript = {
  mood: 'elegant',
  palette: ['#C2410C', '#F59E0B', '#7C2D12'],
  headline: 'Marina Costa',
  tagline: 'Arquitetura que respira',
  scenes: [
    scene('title', 'Marina Costa', { sub: 'Arquitetura & Interiores', durationMs: 2800 }),
    scene('statement', 'Casas que parecem ter sempre estado ali.', { durationMs: 3000 }),
    scene('list', 'No feed', { items: ['Antes e depois', 'Bastidores de obra', 'Materiais e luz'], durationMs: 3400 }),
    scene('stat', 'projetos entregues', { value: '+80', durationMs: 2400 }),
    scene('cta', 'Ver no Instagram', { sub: '@marina.arq' }),
  ],
  hashtags: ['arquitetura', 'interiores'],
};

const RAFAEL_YT: TrailerScript = {
  mood: 'calm',
  palette: ['#0A84FF', '#1D4ED8', '#0F172A'],
  headline: 'Dr. Rafael Lima',
  tagline: 'Cardiologia sem jargão',
  scenes: [
    scene('title', 'Canal do Dr. Rafael', { sub: 'Cardiologia sem jargão', durationMs: 2800 }),
    scene('quote', 'Prevenção é o melhor tratamento. E começa com informação boa.', { durationMs: 3600 }),
    scene('list', 'Toda semana', { items: ['Pressão e colesterol', 'Exercício seguro', 'Mitos do coração'], durationMs: 3400 }),
    scene('cta', 'Assistir no YouTube', { sub: 'Novos vídeos às terças' }),
  ],
  hashtags: ['saude', 'cardiologia'],
};

const JOAO_GH: TrailerScript = {
  mood: 'tech',
  palette: ['#5E5CE6', '#22D3EE', '#0F172A'],
  headline: 'João Albino',
  tagline: 'Código aberto, carreira aberta',
  scenes: [
    scene('title', 'joaoalbino', { sub: 'github.com', durationMs: 2600 }),
    scene('statement', 'TypeScript, ferramentas e muito open source.', { durationMs: 3000 }),
    scene('stat', 'repositórios públicos', { value: '42', durationMs: 2400 }),
    scene('list', 'Destaques', { items: ['CLI de deploy', 'Design tokens', 'Starter Angular'], durationMs: 3400 }),
    scene('cta', 'Ver no GitHub', { sub: 'Estrela se curtir' }),
  ],
  hashtags: ['typescript', 'opensource'],
};

export const DEMO_BIOS: BioData[] = [
  {
    username: 'marina.arq',
    displayName: 'Marina Costa',
    headline: 'Arquiteta & Interiores',
    bio: null,
    avatarUrl: null,
    theme: 'DARK',
    accentColor: '#F97316',
    links: [
      { id: 'd1', platform: 'INSTAGRAM', label: null, handle: 'marina.arq', url: 'https://instagram.com/marina.arq', tileSize: 'L', preview: null, trailer: MARINA_IG },
      { id: 'd2', platform: 'WHATSAPP', label: 'Orçamento', handle: '+5511999990000', url: 'https://wa.me/5511999990000', tileSize: 'S', preview: null, trailer: null },
      { id: 'd3', platform: 'PINTEREST', label: null, handle: 'marinaarq', url: 'https://pinterest.com/marinaarq', tileSize: 'S', preview: null, trailer: null },
      { id: 'd4', platform: 'BEHANCE', label: 'Portfólio', handle: 'marinacosta', url: 'https://behance.net/marinacosta', tileSize: 'W', preview: null, trailer: null },
      { id: 'd5', platform: 'LINKEDIN', label: null, handle: 'marina-costa', url: 'https://linkedin.com/in/marina-costa', tileSize: 'S', preview: null, trailer: null },
      { id: 'd6', platform: 'EMAIL', label: null, handle: 'oi@marina.arq.br', url: 'mailto:oi@marina.arq.br', tileSize: 'S', preview: null, trailer: null },
    ],
  },
  {
    username: 'dr.rafael',
    displayName: 'Dr. Rafael Lima',
    headline: 'Cardiologista · CRM 12345',
    bio: null,
    avatarUrl: null,
    theme: 'DARK',
    accentColor: '#0A84FF',
    links: [
      { id: 'e3', platform: 'YOUTUBE', label: 'Canal', handle: 'drrafael', url: 'https://youtube.com/@drrafael', tileSize: 'L', preview: null, trailer: RAFAEL_YT },
      { id: 'e1', platform: 'WHATSAPP', label: 'Agendar', handle: '+5521988880000', url: 'https://wa.me/5521988880000', tileSize: 'S', preview: null, trailer: null },
      { id: 'e2', platform: 'INSTAGRAM', label: null, handle: 'dr.rafaellima', url: 'https://instagram.com/dr.rafaellima', tileSize: 'S', preview: null, trailer: null },
      { id: 'e4', platform: 'WEBSITE', label: 'Clínica Lima', handle: null, url: 'https://clinicalima.com.br', tileSize: 'W', preview: null, trailer: null },
      { id: 'e6', platform: 'SPOTIFY', label: 'Podcast', handle: null, url: 'https://open.spotify.com/show/x', tileSize: 'S', preview: null, trailer: null },
      { id: 'e5', platform: 'LINKEDIN', label: null, handle: 'rafael-lima', url: 'https://linkedin.com/in/rafael-lima', tileSize: 'S', preview: null, trailer: null },
    ],
  },
  {
    username: 'joao.dev',
    displayName: 'João Albino',
    headline: 'Engenheiro de software',
    bio: null,
    avatarUrl: null,
    theme: 'DARK',
    accentColor: '#5E5CE6',
    links: [
      { id: 'f1', platform: 'GITHUB', label: null, handle: 'joaoalbino', url: 'https://github.com/joaoalbino', tileSize: 'L', preview: null, trailer: JOAO_GH },
      { id: 'f2', platform: 'X', label: null, handle: 'joao_dev', url: 'https://x.com/joao_dev', tileSize: 'S', preview: null, trailer: null },
      { id: 'f4', platform: 'YOUTUBE', label: null, handle: 'joaodev', url: 'https://youtube.com/@joaodev', tileSize: 'S', preview: null, trailer: null },
      { id: 'f5', platform: 'SUBSTACK', label: 'Newsletter', handle: 'joaodev', url: 'https://joaodev.substack.com', tileSize: 'W', preview: null, trailer: null },
      { id: 'f3', platform: 'LINKEDIN', label: null, handle: 'joao-albino', url: 'https://linkedin.com/in/joao-albino', tileSize: 'S', preview: null, trailer: null },
      { id: 'f6', platform: 'TWITCH', label: 'Lives', handle: 'joaodev', url: 'https://twitch.tv/joaodev', tileSize: 'S', preview: null, trailer: null },
    ],
  },
];
