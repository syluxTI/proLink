import { describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

import type { PreviewService } from '../trailers/preview.service.js';
import type { AvatarPaletteService } from './avatar-palette.service.js';
import { SocialProfileService, countsFromText, normalizeBioLinks, parseSocialCount } from './social-profile.service.js';
import { formatCount } from './social-profile.types.js';

const IG_DESCRIPTION = '123 Followers, 45 Following, 67 Posts - Ana Lima (@analima) on Instagram: fotos e cafe';

const IG_HTML = `<!doctype html><html><head>
<meta property="og:title" content="Ana Lima (@analima) &#8226; Instagram photos and videos" />
<meta property="og:description" content="${IG_DESCRIPTION}" />
<meta property="og:image" content="https://cdn.example.com/avatar.jpg" />
</head><body></body></html>`;

function fakePreview(pages: Record<string, string | null>): PreviewService {
  return {
    fetchText: vi.fn(async (url: string) => {
      for (const [fragment, body] of Object.entries(pages)) {
        if (url.includes(fragment)) return body;
      }
      return null;
    }),
    fetchBinary: vi.fn(async () => null),
  } as unknown as PreviewService;
}

function fakePalette(colors: string[] = []): { extract: Mock; service: AvatarPaletteService } {
  const extract = vi.fn(async () => colors);
  return { extract, service: { extract } as unknown as AvatarPaletteService };
}

describe('parseSocialCount', () => {
  it('reads plain integers', () => {
    expect(parseSocialCount('123')).toBe(123);
    expect(parseSocialCount(4567)).toBe(4567);
  });

  it('reads abbreviated english suffixes', () => {
    expect(parseSocialCount('1.2M')).toBe(1_200_000);
    expect(parseSocialCount('12K')).toBe(12_000);
    expect(parseSocialCount('2.5B')).toBe(2_500_000_000);
  });

  it('reads abbreviated portuguese suffixes', () => {
    expect(parseSocialCount('1,2 mi')).toBe(1_200_000);
    expect(parseSocialCount('12 mil')).toBe(12_000);
    expect(parseSocialCount('3,4 milhões')).toBe(3_400_000);
  });

  it('reads grouped thousands in both notations', () => {
    expect(parseSocialCount('1.234.567')).toBe(1_234_567);
    expect(parseSocialCount('1,234,567')).toBe(1_234_567);
    expect(parseSocialCount('1.234')).toBe(1_234);
  });

  it('ignores text without numbers', () => {
    expect(parseSocialCount('seguidores')).toBeNull();
    expect(parseSocialCount(null)).toBeNull();
    expect(parseSocialCount('')).toBeNull();
    expect(parseSocialCount(-5)).toBeNull();
  });
});

describe('normalizeBioLinks', () => {
  it('keeps only http and https links', () => {
    expect(normalizeBioLinks(['https://ana.dev/', 'javascript:alert(1)', 'mailto:ana@ana.dev'])).toEqual([
      'https://ana.dev/',
    ]);
  });

  it('adds https to bare domains and drops invalid entries', () => {
    expect(normalizeBioLinks(['ana.dev', null, undefined, '', 'sem-ponto'])).toEqual(['https://ana.dev/']);
  });

  it('removes duplicates and caps at four links', () => {
    const links = normalizeBioLinks([
      'https://a.dev/',
      'https://a.dev/',
      'https://b.dev/',
      'https://c.dev/',
      'https://d.dev/',
      'https://e.dev/',
    ]);
    expect(links).toEqual(['https://a.dev/', 'https://b.dev/', 'https://c.dev/', 'https://d.dev/']);
  });

  it('drops links longer than 300 characters', () => {
    const long = `https://ana.dev/${'x'.repeat(320)}`;
    expect(normalizeBioLinks([long])).toEqual([]);
  });
});

describe('formatCount', () => {
  it('formats in portuguese short scale', () => {
    expect(formatCount(0)).toBe('0');
    expect(formatCount(999)).toBe('999');
    expect(formatCount(1200)).toBe('1.2 mil');
    expect(formatCount(12_000)).toBe('12 mil');
    expect(formatCount(1_200_000)).toBe('1.2 mi');
    expect(formatCount(null)).toBeNull();
  });
});

describe('countsFromText', () => {
  it('extracts the three counters from an instagram og:description', () => {
    expect(countsFromText(IG_DESCRIPTION)).toEqual({ followers: 123, following: 45, posts: 67 });
  });

  it('extracts abbreviated counters', () => {
    expect(countsFromText('1.2M Followers, 320 Following, 1,234 Posts')).toEqual({
      followers: 1_200_000,
      following: 320,
      posts: 1_234,
    });
  });

  it('extracts portuguese counters', () => {
    expect(countsFromText('12 mil seguidores, 180 seguindo, 45 publicações')).toEqual({
      followers: 12_000,
      following: 180,
      posts: 45,
    });
  });

  it('returns nulls when the text has no counters', () => {
    expect(countsFromText('perfil sem numeros')).toEqual({ followers: null, following: null, posts: null });
    expect(countsFromText(null)).toEqual({ followers: null, following: null, posts: null });
  });
});

describe('SocialProfileService.fetch', () => {
  it('rejects urls that are not http', async () => {
    const service = new SocialProfileService(fakePreview({}), fakePalette().service);
    await expect(service.fetch('INSTAGRAM', 'mailto:ana@ana.dev', 'analima')).resolves.toBeNull();
  });

  it('falls back to the instagram open graph collector', async () => {
    const previews = fakePreview({ 'instagram.com/analima': IG_HTML });
    const palettes = fakePalette(['#101010', '#F0F0F0']);
    const service = new SocialProfileService(previews, palettes.service);

    const profile = await service.fetch('INSTAGRAM', 'https://www.instagram.com/analima/', '@analima');

    expect(profile).not.toBeNull();
    expect(profile?.source).toBe('instagram:og');
    expect(profile?.handle).toBe('analima');
    expect(profile?.displayName).toBe('Ana Lima');
    expect(profile?.followers).toBe(123);
    expect(profile?.following).toBe(45);
    expect(profile?.posts).toBe(67);
    expect(profile?.avatarUrl).toBe('https://cdn.example.com/avatar.jpg');
    expect(profile?.palette).toEqual(['#101010', '#F0F0F0']);
    expect(palettes.extract).toHaveBeenCalledWith('https://cdn.example.com/avatar.jpg');
  });

  it('returns an empty profile when every collector fails', async () => {
    const previews = fakePreview({});
    const palettes = fakePalette();
    const service = new SocialProfileService(previews, palettes.service);

    const profile = await service.fetch('LINKEDIN', 'https://www.linkedin.com/in/ana/', null);

    expect(profile?.source).toBe('none');
    expect(profile?.displayName).toBeNull();
    expect(profile?.palette).toEqual([]);
    expect(palettes.extract).not.toHaveBeenCalled();
  });
});
