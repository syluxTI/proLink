import { beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { AdsImagePlanService, candidatesFrom } from './ads-image-plan.service.js';
import { AdsImageLoadError, type AdsImageSource } from './ads-image.source.js';
import type { AdsImagePlan, PmaxImageFormat } from './ads-image-plan.types.js';

async function png(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: 20, g: 110, b: 200 } } })
    .png()
    .toBuffer();
}

const library = new Map<string, Buffer>();

function source(): AdsImageSource {
  return {
    async load(url: string): Promise<Buffer> {
      const buffer = library.get(url);
      if (!buffer) throw new AdsImageLoadError('o servidor da imagem respondeu HTTP 404');
      return buffer;
    },
  };
}

function formatOf(plan: AdsImagePlan, format: PmaxImageFormat) {
  const entry = plan.formats.find((item) => item.format === format);
  if (!entry) throw new Error(`formato ${format} ausente no plano`);
  return entry;
}

beforeAll(async () => {
  library.set('https://cdn.test/wide.png', await png(1200, 628));
  library.set('https://cdn.test/wide-small.png', await png(382, 200));
  library.set('https://cdn.test/square.png', await png(600, 600));
  library.set('https://cdn.test/avatar.png', await png(256, 256));
  library.set('https://cdn.test/tiny-square.png', await png(120, 120));
  library.set('https://cdn.test/portrait.png', await png(600, 900));
  library.set('https://cdn.test/broken.png', Buffer.from('isso aqui nao e imagem nenhuma', 'utf8'));
});

describe('AdsImagePlanService', () => {
  it('approves a 1.91 by 1 image only for the marketing format', async () => {
    const plan = await new AdsImagePlanService(source()).plan({ galleryUrls: ['https://cdn.test/wide.png'] });
    const marketing = formatOf(plan, 'MARKETING_IMAGE');
    expect(marketing.approved.map((image) => image.url)).toEqual(['https://cdn.test/wide.png']);
    expect(marketing.approved[0]!.width).toBe(1200);
    expect(marketing.approved[0]!.ratio).toBeCloseTo(1.911, 2);
    expect(formatOf(plan, 'SQUARE_MARKETING_IMAGE').approved).toHaveLength(0);
    expect(formatOf(plan, 'LOGO').approved).toHaveLength(0);
    expect(plan.missingFormats).toEqual(['SQUARE_MARKETING_IMAGE', 'LOGO']);
  });

  it('approves a square image for the square format and for the logo', async () => {
    const plan = await new AdsImagePlanService(source()).plan({ avatarUrl: 'https://cdn.test/square.png' });
    expect(formatOf(plan, 'SQUARE_MARKETING_IMAGE').approved).toHaveLength(1);
    expect(formatOf(plan, 'LOGO').approved).toHaveLength(1);
    expect(plan.missingFormats).toEqual(['MARKETING_IMAGE']);
    expect(plan.measured[0]!.origin).toBe('AVATAR');
  });

  it('rejects by aspect ratio with a reason in portuguese', async () => {
    const plan = await new AdsImagePlanService(source()).plan({ galleryUrls: ['https://cdn.test/portrait.png'] });
    const square = formatOf(plan, 'SQUARE_MARKETING_IMAGE');
    expect(square.approved).toHaveLength(0);
    expect(square.rejected[0]!.reason).toContain('600x900');
    expect(square.rejected[0]!.reason).toContain('proporção 1:1');
    expect(formatOf(plan, 'MARKETING_IMAGE').rejected[0]!.reason).toContain('1.91:1');
  });

  it('rejects by minimum size even when the aspect ratio is right', async () => {
    const plan = await new AdsImagePlanService(source()).plan({
      galleryUrls: ['https://cdn.test/wide-small.png', 'https://cdn.test/tiny-square.png'],
    });
    const marketing = formatOf(plan, 'MARKETING_IMAGE');
    expect(marketing.approved).toHaveLength(0);
    const tooSmall = marketing.rejected.find((item) => item.url === 'https://cdn.test/wide-small.png');
    expect(tooSmall!.reason).toContain('abaixo do mínimo de 600x314');
    const logo = formatOf(plan, 'LOGO');
    expect(logo.approved).toHaveLength(0);
    expect(logo.rejected.find((item) => item.url === 'https://cdn.test/tiny-square.png')!.reason).toContain(
      'abaixo do mínimo de 128x128',
    );
  });

  it('accepts a 256 by 256 avatar as a logo but refuses it as a square marketing image', async () => {
    const plan = await new AdsImagePlanService(source()).plan({ avatarUrl: 'https://cdn.test/avatar.png' });
    expect(formatOf(plan, 'LOGO').approved).toHaveLength(1);
    expect(formatOf(plan, 'SQUARE_MARKETING_IMAGE').rejected[0]!.reason).toContain('abaixo do mínimo de 300x300');
  });

  it('separates what it could not download or read', async () => {
    const plan = await new AdsImagePlanService(source()).plan({
      avatarUrl: 'https://cdn.test/sumiu.png',
      galleryUrls: ['https://cdn.test/broken.png', 'https://cdn.test/square.png'],
    });
    expect(plan.unreadable).toHaveLength(2);
    expect(plan.unreadable[0]!.reason).toContain('HTTP 404');
    expect(plan.unreadable[1]!.reason).toContain('não é uma imagem');
    expect(plan.measured).toHaveLength(1);
    expect(formatOf(plan, 'LOGO').approved).toHaveLength(1);
  });

  it('ranks the approved images from the largest to the smallest and ignores repeated urls', async () => {
    const plan = await new AdsImagePlanService(source()).plan({
      avatarUrl: 'https://cdn.test/avatar.png',
      galleryUrls: ['https://cdn.test/square.png', 'https://cdn.test/square.png'],
    });
    expect(plan.measured).toHaveLength(2);
    expect(formatOf(plan, 'LOGO').approved.map((image) => image.width)).toEqual([600, 256]);
  });

  it('keeps the origin of every url it received', () => {
    const candidates = candidatesFrom({
      avatarUrl: ' https://cdn.test/avatar.png ',
      linkCoverUrls: ['https://cdn.test/wide.png', null, ''],
      galleryUrls: ['https://cdn.test/square.png', 'https://cdn.test/avatar.png'],
    });
    expect(candidates).toEqual([
      { url: 'https://cdn.test/avatar.png', origin: 'AVATAR' },
      { url: 'https://cdn.test/wide.png', origin: 'LINK_COVER' },
      { url: 'https://cdn.test/square.png', origin: 'GALLERY' },
    ]);
  });
});
