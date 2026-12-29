import { MAX_FILM_CONTEXTS, releaseWebglSlot, requestWebglSlot, resetWebglBudget, usedWebglSlots, webglSupported } from './webgl-budget';

describe('orcamento de contextos webgl', () => {
  beforeEach(() => resetWebglBudget());
  afterEach(() => resetWebglBudget());

  it('concede vagas ate o teto', () => {
    const slots = [];
    for (let i = 0; i < MAX_FILM_CONTEXTS; i++) {
      const slot = requestWebglSlot(0);
      expect(slot).not.toBeNull();
      slots.push(slot);
    }
    expect(usedWebglSlots()).toBe(MAX_FILM_CONTEXTS);
    expect(slots.every((slot) => slot!.active)).toBe(true);
  });

  it('nega quem chega acima do teto com a mesma prioridade', () => {
    for (let i = 0; i < MAX_FILM_CONTEXTS; i++) requestWebglSlot(1);
    expect(requestWebglSlot(1)).toBeNull();
    expect(requestWebglSlot(0)).toBeNull();
    expect(usedWebglSlots()).toBe(MAX_FILM_CONTEXTS);
  });

  it('prioridade maior toma a vaga da menor e avisa quem perdeu', () => {
    const weak = requestWebglSlot(0)!;
    for (let i = 1; i < MAX_FILM_CONTEXTS; i++) requestWebglSlot(5);
    let revoked = 0;
    weak.onRevoke = () => {
      revoked++;
    };

    const strong = requestWebglSlot(9);
    expect(strong).not.toBeNull();
    expect(revoked).toBe(1);
    expect(weak.active).toBe(false);
    expect(strong!.active).toBe(true);
    expect(usedWebglSlots()).toBe(MAX_FILM_CONTEXTS);
  });

  it('a liberacao devolve a vaga para o proximo', () => {
    const first = requestWebglSlot(0)!;
    for (let i = 1; i < MAX_FILM_CONTEXTS; i++) requestWebglSlot(0);
    expect(requestWebglSlot(0)).toBeNull();

    releaseWebglSlot(first);
    expect(first.active).toBe(false);
    expect(usedWebglSlots()).toBe(MAX_FILM_CONTEXTS - 1);

    const next = requestWebglSlot(0);
    expect(next).not.toBeNull();
    expect(usedWebglSlots()).toBe(MAX_FILM_CONTEXTS);
  });

  it('liberar duas vezes ou liberar nada nao mexe no orcamento', () => {
    const slot = requestWebglSlot(0)!;
    releaseWebglSlot(slot);
    releaseWebglSlot(slot);
    releaseWebglSlot(null);
    expect(usedWebglSlots()).toBe(0);
  });

  it('a revogacao nao dispara para quem ja soltou a vaga', () => {
    const slot = requestWebglSlot(0)!;
    let revoked = 0;
    slot.onRevoke = () => {
      revoked++;
    };
    releaseWebglSlot(slot);
    for (let i = 0; i < MAX_FILM_CONTEXTS + 2; i++) requestWebglSlot(9);
    expect(revoked).toBe(0);
  });
});

describe('deteccao de suporte a webgl', () => {
  it('aceita um criador de contexto falso', () => {
    expect(webglSupported(() => ({ drawingBufferWidth: 1 }))).toBe(true);
    expect(webglSupported(() => null)).toBe(false);
  });

  it('nao quebra quando o criador explode', () => {
    expect(
      webglSupported(() => {
        throw new Error('sem contexto');
      }),
    ).toBe(false);
  });
});
