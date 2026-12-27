import { defaultLayout, emptySlot, normalizeLayout, slotHasMedia, type MediaSlot } from './page-layout';

function slot(overrides: Partial<MediaSlot> = {}): MediaSlot {
  return { ...emptySlot(), ...overrides };
}

describe('slotHasMedia', () => {
  it('o espaco que o usuario nunca preencheu nao conta como preenchido', () => {
    expect(slotHasMedia(emptySlot())).toBe(false);
  });

  it('url em branco nao conta como preenchido', () => {
    expect(slotHasMedia(slot({ mediaUrl: '' }))).toBe(false);
    expect(slotHasMedia(slot({ mediaUrl: '   ' }))).toBe(false);
  });

  it('imagem enviada conta como preenchido', () => {
    expect(slotHasMedia(slot({ source: 'IMAGE', mediaUrl: '/api/uploads/foto.webp' }))).toBe(true);
  });

  it('video enviado conta como preenchido', () => {
    expect(slotHasMedia(slot({ source: 'VIDEO', mediaUrl: 'https://cdn.sylux.app/clipe.mp4' }))).toBe(true);
  });

  it('o slot de trailer por IA nao tem midia propria', () => {
    expect(slotHasMedia(slot({ source: 'AI', platform: 'INSTAGRAM' }))).toBe(false);
  });
});

describe('layout padrao', () => {
  it('nasce com um espaco livre, que e o que precisa ficar escondido na pagina publica', () => {
    const layout = defaultLayout('#0066FF');
    expect(layout.slots).toHaveLength(1);
    expect(layout.slots.every((item) => slotHasMedia(item))).toBe(false);
  });

  it('um layout gravado sem midia continua sem midia depois de normalizado', () => {
    const layout = normalizeLayout({ slots: [{ id: 'a', platform: null, source: 'AI', mediaUrl: null }] }, '#0066FF');
    expect(layout.slots.some((item) => slotHasMedia(item))).toBe(false);
  });
});
