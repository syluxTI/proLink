import type { I18nService } from '../../core/i18n/i18n.service';
import type { PlatformTextService } from '../../core/platforms/platform-text';
import type { TrailerScript } from '../../core/api/trailer.types';
import type { BioData } from '../../shared/bio-screen/bio-screen';

type Scene = TrailerScript['scenes'][number];

const scene = (kind: Scene['kind'], text: string, extra: Partial<Scene> = {}): Scene => ({
  kind,
  text,
  sub: null,
  items: null,
  value: null,
  emoji: null,
  durationMs: 2600,
  ...extra,
});

export function demoBios(i18n: I18nService, platforms: PlatformTextService): BioData[] {
  const t = i18n.t;

  const marinaTrailer: TrailerScript = {
    mood: 'elegant',
    palette: ['#C2410C', '#F59E0B', '#7C2D12'],
    headline: 'Marina Costa',
    tagline: t('demo.marina.tagline'),
    scenes: [
      scene('title', 'Marina Costa', { sub: t('demo.marina.scene1.sub'), durationMs: 2800 }),
      scene('statement', t('demo.marina.scene2'), { durationMs: 3000 }),
      scene('list', t('demo.marina.scene3.title'), {
        items: [t('demo.marina.scene3.item1'), t('demo.marina.scene3.item2'), t('demo.marina.scene3.item3')],
        durationMs: 3400,
      }),
      scene('stat', t('demo.marina.scene4'), { value: '+80', durationMs: 2400 }),
      scene('cta', platforms.cta('INSTAGRAM'), { sub: '@marina.arq' }),
    ],
    hashtags: ['arquitetura', 'interiores'],
  };

  const rafaelTrailer: TrailerScript = {
    mood: 'calm',
    palette: ['#0A84FF', '#1D4ED8', '#0F172A'],
    headline: 'Dr. Rafael Lima',
    tagline: t('demo.rafael.tagline'),
    scenes: [
      scene('title', t('demo.rafael.scene1.title'), { sub: t('demo.rafael.scene1.sub'), durationMs: 2800 }),
      scene('quote', t('demo.rafael.scene2'), { durationMs: 3600 }),
      scene('list', t('demo.rafael.scene3.title'), {
        items: [t('demo.rafael.scene3.item1'), t('demo.rafael.scene3.item2'), t('demo.rafael.scene3.item3')],
        durationMs: 3400,
      }),
      scene('cta', platforms.cta('YOUTUBE'), { sub: t('demo.rafael.scene4.sub') }),
    ],
    hashtags: ['saude', 'cardiologia'],
  };

  const joaoTrailer: TrailerScript = {
    mood: 'tech',
    palette: ['#5E5CE6', '#22D3EE', '#0F172A'],
    headline: 'João Albino',
    tagline: t('demo.joao.tagline'),
    scenes: [
      scene('title', 'joaoalbino', { sub: 'github.com', durationMs: 2600 }),
      scene('statement', t('demo.joao.scene2'), { durationMs: 3000 }),
      scene('stat', t('demo.joao.scene3'), { value: '42', durationMs: 2400 }),
      scene('list', t('demo.joao.scene4.title'), {
        items: [t('demo.joao.scene4.item1'), t('demo.joao.scene4.item2'), t('demo.joao.scene4.item3')],
        durationMs: 3400,
      }),
      scene('cta', platforms.cta('GITHUB'), { sub: t('demo.joao.scene5.sub') }),
    ],
    hashtags: ['typescript', 'opensource'],
  };

  return [
    {
      username: 'marina.arq',
      displayName: 'Marina Costa',
      headline: t('demo.marina.headline'),
      bio: null,
      avatarUrl: null,
      theme: 'DARK',
      accentColor: '#F97316',
      links: [
        { id: 'd1', platform: 'INSTAGRAM', label: null, handle: 'marina.arq', url: 'https://instagram.com/marina.arq', tileSize: 'L', preview: null, trailer: marinaTrailer },
        { id: 'd2', platform: 'WHATSAPP', label: t('demo.label.quote'), handle: '+5511999990000', url: 'https://wa.me/5511999990000', tileSize: 'S', preview: null, trailer: null },
        { id: 'd3', platform: 'PINTEREST', label: null, handle: 'marinaarq', url: 'https://pinterest.com/marinaarq', tileSize: 'S', preview: null, trailer: null },
        { id: 'd4', platform: 'BEHANCE', label: t('demo.label.portfolio'), handle: 'marinacosta', url: 'https://behance.net/marinacosta', tileSize: 'W', preview: null, trailer: null },
        { id: 'd5', platform: 'LINKEDIN', label: null, handle: 'marina-costa', url: 'https://linkedin.com/in/marina-costa', tileSize: 'S', preview: null, trailer: null },
        { id: 'd6', platform: 'EMAIL', label: null, handle: 'oi@marina.arq.br', url: 'mailto:oi@marina.arq.br', tileSize: 'S', preview: null, trailer: null },
      ],
    },
    {
      username: 'dr.rafael',
      displayName: 'Dr. Rafael Lima',
      headline: t('demo.rafael.headline'),
      bio: null,
      avatarUrl: null,
      theme: 'DARK',
      accentColor: '#0A84FF',
      links: [
        { id: 'e3', platform: 'YOUTUBE', label: t('demo.label.channel'), handle: 'drrafael', url: 'https://youtube.com/@drrafael', tileSize: 'L', preview: null, trailer: rafaelTrailer },
        { id: 'e1', platform: 'WHATSAPP', label: t('demo.label.schedule'), handle: '+5521988880000', url: 'https://wa.me/5521988880000', tileSize: 'S', preview: null, trailer: null },
        { id: 'e2', platform: 'INSTAGRAM', label: null, handle: 'dr.rafaellima', url: 'https://instagram.com/dr.rafaellima', tileSize: 'S', preview: null, trailer: null },
        { id: 'e4', platform: 'WEBSITE', label: t('demo.label.clinic'), handle: null, url: 'https://clinicalima.com.br', tileSize: 'W', preview: null, trailer: null },
        { id: 'e6', platform: 'SPOTIFY', label: t('demo.label.podcast'), handle: null, url: 'https://open.spotify.com/show/x', tileSize: 'S', preview: null, trailer: null },
        { id: 'e5', platform: 'LINKEDIN', label: null, handle: 'rafael-lima', url: 'https://linkedin.com/in/rafael-lima', tileSize: 'S', preview: null, trailer: null },
      ],
    },
    {
      username: 'joao.dev',
      displayName: 'João Albino',
      headline: t('demo.joao.headline'),
      bio: null,
      avatarUrl: null,
      theme: 'DARK',
      accentColor: '#5E5CE6',
      links: [
        { id: 'f1', platform: 'GITHUB', label: null, handle: 'joaoalbino', url: 'https://github.com/joaoalbino', tileSize: 'L', preview: null, trailer: joaoTrailer },
        { id: 'f2', platform: 'X', label: null, handle: 'joao_dev', url: 'https://x.com/joao_dev', tileSize: 'S', preview: null, trailer: null },
        { id: 'f4', platform: 'YOUTUBE', label: null, handle: 'joaodev', url: 'https://youtube.com/@joaodev', tileSize: 'S', preview: null, trailer: null },
        { id: 'f5', platform: 'SUBSTACK', label: t('demo.label.newsletter'), handle: 'joaodev', url: 'https://joaodev.substack.com', tileSize: 'W', preview: null, trailer: null },
        { id: 'f3', platform: 'LINKEDIN', label: null, handle: 'joao-albino', url: 'https://linkedin.com/in/joao-albino', tileSize: 'S', preview: null, trailer: null },
        { id: 'f6', platform: 'TWITCH', label: t('demo.label.lives'), handle: 'joaodev', url: 'https://twitch.tv/joaodev', tileSize: 'S', preview: null, trailer: null },
      ],
    },
  ];
}
