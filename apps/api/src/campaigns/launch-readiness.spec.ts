import { describe, expect, it } from 'vitest';
import {
  assetsComplete,
  type LaunchCandidate,
  missingForLaunch,
  parseGeneratedCopy,
  parseImageAssets,
  readyForLaunch,
} from './launch-readiness.js';

const ACCEPTED = new Date('2026-12-20T09:00:00Z');

const COPY = {
  headlines: ['Studio Ana', 'Design que vende', 'Projetos sob medida'],
  longHeadlines: ['Projetos de interiores sob medida para a sua casa'],
  descriptions: ['Atendimento em São Paulo e região.', 'Agende uma visita sem compromisso.'],
  businessName: 'Studio Ana',
};

const IMAGES = {
  marketing: 'https://cdn.sylux.app/camp-1/marketing.jpg',
  square: 'https://cdn.sylux.app/camp-1/square.jpg',
  logo: 'https://cdn.sylux.app/camp-1/logo.png',
};

function candidate(overrides: Partial<LaunchCandidate> = {}): LaunchCandidate {
  return {
    budgetCents: 9000,
    startsAt: new Date('2026-12-26T00:00:00Z'),
    endsAt: new Date('2027-01-10T00:00:00Z'),
    businessName: 'Studio Ana',
    finalUrl: 'https://ana.example.com/promo',
    generatedCopy: COPY,
    imageAssets: IMAGES,
    authorizedAt: ACCEPTED,
    authorizationVersion: 'v2',
    policyAcceptedAt: ACCEPTED,
    imageRightsAcceptedAt: ACCEPTED,
    spendAuthorizedAt: ACCEPTED,
    channels: [{ active: true }],
    ...overrides,
  };
}

describe('missingForLaunch', () => {
  it('finds nothing missing in a complete Performance Max campaign', () => {
    expect(missingForLaunch(candidate(), 5000)).toEqual([]);
    expect(readyForLaunch(candidate(), 5000)).toBe(true);
  });

  it('asks for the minimum budget', () => {
    expect(missingForLaunch(candidate({ budgetCents: 4999 }), 5000)).toEqual(['O orçamento mínimo de uma campanha é R$ 50,00.']);
  });

  it('asks for the running window when there is no date', () => {
    expect(missingForLaunch(candidate({ startsAt: null, endsAt: null }), 5000)).toEqual(['Escolha o período de veiculação da campanha.']);
  });

  it('asks for a window that ends after it starts', () => {
    const starts = new Date('2027-01-10T00:00:00Z');
    expect(missingForLaunch(candidate({ startsAt: starts, endsAt: starts }), 5000)).toEqual([
      'A data final precisa ser depois da data inicial.',
    ]);
  });

  it('asks for an active channel', () => {
    expect(missingForLaunch(candidate({ channels: [{ active: false }] }), 5000)).toEqual(['Escolha ao menos um canal de veiculação.']);
    expect(missingForLaunch(candidate({ channels: [] }), 5000)).toEqual(['Escolha ao menos um canal de veiculação.']);
  });

  it('asks for a landing page that is an http or https url', () => {
    const expected = ['Informe a página de destino do anúncio com uma URL http ou https.'];
    expect(missingForLaunch(candidate({ finalUrl: null }), 5000)).toEqual(expected);
    expect(missingForLaunch(candidate({ finalUrl: 'ana.example.com' }), 5000)).toEqual(expected);
    expect(missingForLaunch(candidate({ finalUrl: 'ftp://ana.example.com' }), 5000)).toEqual(expected);
  });

  it('asks for the business name', () => {
    expect(missingForLaunch(candidate({ businessName: '   ' }), 5000)).toEqual(['Informe o nome do negócio que aparece no anúncio.']);
  });

  it('asks for each one of the three consents of the current term', () => {
    expect(missingForLaunch(candidate({ policyAcceptedAt: null }), 5000)).toEqual([
      'Aceite a autorização de veiculação de anúncios em nome da sua marca, com uso do seu nome e do seu logo.',
    ]);
    expect(missingForLaunch(candidate({ imageRightsAcceptedAt: null }), 5000)).toEqual([
      'Declare que você detém os direitos das imagens e dos vídeos que enviou.',
    ]);
    expect(missingForLaunch(candidate({ spendAuthorizedAt: null }), 5000)).toEqual([
      'Confirme que o orçamento contratado é gasto em mídia e não é reembolsável depois de veiculado.',
    ]);
  });

  it('asks for the three consents again when the campaign was signed on the old term', () => {
    expect(missingForLaunch(candidate({ authorizationVersion: 'v1' }), 5000)).toHaveLength(3);
  });

  it('asks for the approved copy when it is absent or short of the minimum', () => {
    const expected = 'Aprove os textos do anúncio: pelo menos 3 títulos, 1 título longo e 2 descrições.';
    expect(missingForLaunch(candidate({ generatedCopy: null }), 5000)).toEqual([expected]);
    expect(missingForLaunch(candidate({ generatedCopy: { ...COPY, headlines: ['Studio Ana', 'Design'] } }), 5000)).toEqual([expected]);
    expect(missingForLaunch(candidate({ generatedCopy: { ...COPY, descriptions: ['Só uma.'] } }), 5000)).toEqual([expected]);
    expect(missingForLaunch(candidate({ generatedCopy: { ...COPY, longHeadlines: [] } }), 5000)).toEqual([expected]);
    expect(missingForLaunch(candidate({ generatedCopy: { ...COPY, businessName: '  ' } }), 5000)).toEqual([expected]);
  });

  it('asks for the three image formats', () => {
    const expected = ['Escolha as imagens do anúncio nos três formatos: paisagem, quadrada e logo.'];
    expect(missingForLaunch(candidate({ imageAssets: null }), 5000)).toEqual(expected);
    expect(missingForLaunch(candidate({ imageAssets: { marketing: IMAGES.marketing, square: IMAGES.square } }), 5000)).toEqual(expected);
    expect(missingForLaunch(candidate({ imageAssets: { ...IMAGES, logo: '' } }), 5000)).toEqual(expected);
  });

  it('lists every pending item of an empty draft in the order of the step by step', () => {
    const draft = candidate({
      budgetCents: 0,
      startsAt: null,
      endsAt: null,
      businessName: null,
      finalUrl: null,
      generatedCopy: null,
      imageAssets: null,
      authorizedAt: null,
      authorizationVersion: null,
      policyAcceptedAt: null,
      imageRightsAcceptedAt: null,
      spendAuthorizedAt: null,
      channels: [{ active: false }],
    });

    expect(missingForLaunch(draft, 5000)).toEqual([
      'O orçamento mínimo de uma campanha é R$ 50,00.',
      'Escolha o período de veiculação da campanha.',
      'Escolha ao menos um canal de veiculação.',
      'Informe a página de destino do anúncio com uma URL http ou https.',
      'Informe o nome do negócio que aparece no anúncio.',
      'Aceite a autorização de veiculação de anúncios em nome da sua marca, com uso do seu nome e do seu logo.',
      'Declare que você detém os direitos das imagens e dos vídeos que enviou.',
      'Confirme que o orçamento contratado é gasto em mídia e não é reembolsável depois de veiculado.',
      'Aprove os textos do anúncio: pelo menos 3 títulos, 1 título longo e 2 descrições.',
      'Escolha as imagens do anúncio nos três formatos: paisagem, quadrada e logo.',
    ]);
  });
});

describe('asset parsing', () => {
  it('reads the approved copy stored as json', () => {
    expect(parseGeneratedCopy(COPY)).toMatchObject({ businessName: 'Studio Ana', headlines: COPY.headlines });
    expect(parseGeneratedCopy([])).toBeNull();
    expect(parseGeneratedCopy('texto')).toBeNull();
    expect(parseGeneratedCopy(null)).toBeNull();
  });

  it('reads the chosen image urls by format', () => {
    expect(parseImageAssets(IMAGES)).toEqual(IMAGES);
    expect(parseImageAssets({ marketing: IMAGES.marketing })).toBeNull();
  });

  it('says when both the text and the image assets are complete', () => {
    expect(assetsComplete({ generatedCopy: COPY, imageAssets: IMAGES })).toBe(true);
    expect(assetsComplete({ generatedCopy: COPY, imageAssets: null })).toBe(false);
  });
});
