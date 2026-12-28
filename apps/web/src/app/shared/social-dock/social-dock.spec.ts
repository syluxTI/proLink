import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { SocialDock } from './social-dock';
import { SocialIconsService, type SocialIconPayload } from '../../core/api/social-icons.service';
import type { IconStyle } from '../../core/layout/page-layout';
import type { Platform, SavedSocialIcon } from '../../core/api/api.types';

const STYLE: IconStyle = { background: 'rgba(255,255,255,0.1)', fill: '#FFFFFF', shape: 'SQUIRCLE', outline: true, items: [] };

class FakeApi {
  readonly created: SocialIconPayload[] = [];
  readonly updated: { id: string; payload: Partial<SocialIconPayload> }[] = [];
  readonly removed: string[] = [];
  rows: SavedSocialIcon[] = [];
  fail = false;

  private answer(): Promise<SavedSocialIcon[]> {
    if (this.fail) return Promise.reject(new Error('offline'));
    return Promise.resolve(this.rows);
  }

  create(payload: SocialIconPayload): Promise<SavedSocialIcon[]> {
    this.created.push(payload);
    this.rows = [
      ...this.rows,
      { id: `id-${this.rows.length + 1}`, platform: payload.platform, url: payload.url, position: this.rows.length },
    ];
    return this.answer();
  }

  update(id: string, payload: Partial<SocialIconPayload>): Promise<SavedSocialIcon[]> {
    this.updated.push({ id, payload });
    return this.answer();
  }

  remove(id: string): Promise<SavedSocialIcon[]> {
    this.removed.push(id);
    this.rows = this.rows.filter((row) => row.id !== id);
    return this.answer();
  }

  reorder(): Promise<SavedSocialIcon[]> {
    return this.answer();
  }
}

let api: FakeApi;

function build(items: SavedSocialIcon[] = []): ComponentFixture<SocialDock> {
  api = new FakeApi();
  api.rows = [...items];
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideHttpClient(),
      provideRouter([]),
      { provide: SocialIconsService, useValue: api },
    ],
  });
  const fixture = TestBed.createComponent(SocialDock);
  fixture.componentRef.setInput('icons', STYLE);
  fixture.componentRef.setInput('items', items);
  fixture.detectChanges();
  return fixture;
}

function press(fixture: ComponentFixture<SocialDock>, selector: string): void {
  const node = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  if (!node) throw new Error(`nao achei ${selector}`);
  node.click();
  fixture.detectChanges();
}

function rectAt(top: number, left: number, size = 46): DOMRect {
  return {
    top,
    bottom: top + size,
    left,
    right: left + size,
    width: size,
    height: size,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

function anchorAdd(fixture: ComponentFixture<SocialDock>, rect: DOMRect): HTMLElement {
  const add = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.dock-add');
  if (!add) throw new Error('nao achei .dock-add');
  add.getBoundingClientRect = () => rect;
  return add;
}

function clipHost(fixture: ComponentFixture<SocialDock>, rect: DOMRect): void {
  const host = fixture.nativeElement as HTMLElement;
  host.style.overflow = 'hidden';
  host.getBoundingClientRect = () => rect;
}

function box(top: number, bottom: number, left: number, right: number): DOMRect {
  return { top, bottom, left, right, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => ({}) } as DOMRect;
}

function popOf(fixture: ComponentFixture<SocialDock>): HTMLElement | null {
  return (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.dock-pop');
}

const POP_MARGIN = 8;
const FALLBACK_W = 272;

describe('dock de redes grava direto na api', () => {
  it('mostra o botao mais mesmo sem nenhuma rede', () => {
    const fixture = build();
    expect((fixture.nativeElement as HTMLElement).querySelector('.dock-add')).not.toBeNull();
  });

  it('o botao mais abre o seletor sem gravar nada', () => {
    const fixture = build();
    press(fixture, '.dock-add');

    expect(fixture.componentInstance.draft()).toBeNull();
    expect(api.created).toHaveLength(0);
    expect((fixture.nativeElement as HTMLElement).querySelector('.pop-rail')).not.toBeNull();
  });

  it('as redes ficam numa fileira unica para rolar na horizontal', () => {
    const fixture = build();
    press(fixture, '.dock-add');

    const rail = (fixture.nativeElement as HTMLElement).querySelector('.pop-rail');
    expect(rail!.querySelectorAll('.pop-net').length).toBeGreaterThan(6);
  });

  it('os dois seletores de cor ficam no mesmo tooltip', () => {
    const fixture = build();
    press(fixture, '.dock-add');

    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.pop-colors .color-chip').length).toBe(2);
  });

  it('escolher a rede troca o tooltip pelo campo do sufixo', () => {
    const fixture = build();
    press(fixture, '.dock-add');

    fixture.componentInstance.startDraft('INSTAGRAM');
    fixture.detectChanges();

    expect(fixture.componentInstance.wantsHandle()).toBe(true);
    expect((fixture.nativeElement as HTMLElement).querySelector('#dock-handle')).not.toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelector('.pop-rail')).toBeNull();
  });

  it('adicionar grava na api com o endereco montado', async () => {
    const fixture = build();
    let saved: SavedSocialIcon[] | null = null;
    fixture.componentInstance.itemsChange.subscribe((value) => (saved = value));

    fixture.componentInstance.startDraft('INSTAGRAM');
    fixture.componentInstance.setHandle('@garagemana');
    await fixture.componentInstance.commitDraft();

    expect(api.created).toEqual([{ platform: 'INSTAGRAM', url: 'https://instagram.com/garagemana' }]);
    expect(saved).toEqual([{ id: 'id-1', platform: 'INSTAGRAM', url: 'https://instagram.com/garagemana', position: 0 }]);
  });

  it('rede sem padrao de usuario grava o endereco completo', async () => {
    const fixture = build();

    fixture.componentInstance.startDraft('WEBSITE');
    fixture.detectChanges();
    expect(fixture.componentInstance.wantsHandle()).toBe(false);

    fixture.componentInstance.setUrl('https://garagemana.com.br');
    await fixture.componentInstance.commitDraft();

    expect(api.created).toEqual([{ platform: 'WEBSITE', url: 'https://garagemana.com.br' }]);
  });

  it('e-mail grava como mailto', async () => {
    const fixture = build();

    fixture.componentInstance.startDraft('EMAIL');
    fixture.componentInstance.setHandle('ana@example.com');
    await fixture.componentInstance.commitDraft();

    expect(api.created).toEqual([{ platform: 'EMAIL', url: 'mailto:ana@example.com' }]);
  });

  it('nao chama a api com o campo vazio', async () => {
    const fixture = build();

    fixture.componentInstance.startDraft('INSTAGRAM');
    await fixture.componentInstance.commitDraft();

    expect(fixture.componentInstance.ready()).toBe(false);
    expect(api.created).toHaveLength(0);
  });

  it('cancelar apaga a rede escolhida, fecha o seletor e nao chama a api', () => {
    const fixture = build();

    press(fixture, '.dock-add');
    fixture.componentInstance.startDraft('INSTAGRAM');
    fixture.componentInstance.setHandle('garagemana');
    fixture.detectChanges();
    press(fixture, '.pop-actions .chip.ghost');

    expect(api.created).toHaveLength(0);
    expect(fixture.componentInstance.draft()).toBeNull();
    expect(fixture.componentInstance.open()).toBe(false);
    expect(popOf(fixture)).toBeNull();
  });

  it('cancelar a edicao de um icone tambem fecha', () => {
    const row: SavedSocialIcon = { id: 'abc', platform: 'INSTAGRAM', url: 'https://instagram.com/garagemana', position: 0 };
    const fixture = build([row]);

    press(fixture, '.dock-icon');
    expect(popOf(fixture)).not.toBeNull();
    press(fixture, '.pop-actions .chip.ghost');

    expect(fixture.componentInstance.draft()).toBeNull();
    expect(popOf(fixture)).toBeNull();
  });

  it('concluir o adicionar fecha o seletor', async () => {
    const fixture = build();

    press(fixture, '.dock-add');
    fixture.componentInstance.startDraft('INSTAGRAM');
    fixture.componentInstance.setHandle('garagemana');
    await fixture.componentInstance.commitDraft();
    fixture.detectChanges();

    expect(fixture.componentInstance.open()).toBe(false);
    expect(popOf(fixture)).toBeNull();
  });

  it('tocar num icone existente abre o formulario preenchido e salva por cima', async () => {
    const row: SavedSocialIcon = { id: 'abc', platform: 'INSTAGRAM', url: 'https://instagram.com/garagemana', position: 0 };
    const fixture = build([row]);

    press(fixture, '.dock-icon');
    expect(fixture.componentInstance.draft()?.handle).toBe('garagemana');
    expect(fixture.componentInstance.draft()?.id).toBe('abc');

    fixture.componentInstance.setHandle('garagem.ana');
    await fixture.componentInstance.commitDraft();

    expect(api.updated).toEqual([
      { id: 'abc', payload: { platform: 'INSTAGRAM', url: 'https://instagram.com/garagem.ana' } },
    ]);
    expect(api.created).toHaveLength(0);
  });

  it('o x remove pela api', async () => {
    const row: SavedSocialIcon = { id: 'abc', platform: 'INSTAGRAM', url: 'https://instagram.com/garagemana', position: 0 };
    const fixture = build([row]);
    let saved: SavedSocialIcon[] | null = null;
    fixture.componentInstance.itemsChange.subscribe((value) => (saved = value));

    await fixture.componentInstance.removeIcon('abc');

    expect(api.removed).toEqual(['abc']);
    expect(saved).toEqual([]);
  });

  it('o x apaga a rede escolhida no seletor e mantem o seletor aberto', async () => {
    const row: SavedSocialIcon = { id: 'abc', platform: 'TIKTOK', url: 'https://tiktok.com/@ana', position: 0 };
    const fixture = build([row]);

    press(fixture, '.dock-add');
    fixture.componentInstance.startDraft('INSTAGRAM');
    fixture.componentInstance.setHandle('garagemana');
    fixture.detectChanges();
    press(fixture, '.dock-drop');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(api.removed).toEqual(['abc']);
    expect(fixture.componentInstance.draft()).toBeNull();
    expect(fixture.componentInstance.open()).toBe(true);
    expect((fixture.nativeElement as HTMLElement).querySelector('.pop-rail')).not.toBeNull();
  });

  it('o x do icone em edicao apaga o rascunho e fecha', async () => {
    const row: SavedSocialIcon = { id: 'abc', platform: 'INSTAGRAM', url: 'https://instagram.com/garagemana', position: 0 };
    const fixture = build([row]);

    press(fixture, '.dock-icon');
    expect(fixture.componentInstance.draft()?.id).toBe('abc');
    press(fixture, '.dock-drop');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(api.removed).toEqual(['abc']);
    expect(fixture.componentInstance.draft()).toBeNull();
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('falha da api nao emite lista nem perde o que foi digitado', async () => {
    const fixture = build();
    api.fail = true;
    let emitted = 0;
    fixture.componentInstance.itemsChange.subscribe(() => (emitted += 1));

    fixture.componentInstance.startDraft('INSTAGRAM');
    fixture.componentInstance.setHandle('garagemana');
    await fixture.componentInstance.commitDraft();

    expect(emitted).toBe(0);
    expect(fixture.componentInstance.draft()?.handle).toBe('garagemana');
    expect(fixture.componentInstance.busy()).toBe(false);
  });

  it('mostra o endereco da rede como prefixo do campo', () => {
    const fixture = build();

    press(fixture, '.dock-add');
    fixture.componentInstance.startDraft('FACEBOOK');
    fixture.detectChanges();

    expect(fixture.componentInstance.handlePrefix()).toBe('facebook.com/');
    const prefix = (fixture.nativeElement as HTMLElement).querySelector('.prefixed .prefix');
    expect(prefix!.textContent!.trim()).toBe('facebook.com/');
  });

  it('o prefixo acompanha o padrao de cada rede', () => {
    const fixture = build();
    const cases: [Platform, string][] = [
      ['INSTAGRAM', 'instagram.com/'],
      ['TIKTOK', 'tiktok.com/@'],
      ['LINKEDIN', 'linkedin.com/in/'],
      ['WHATSAPP', 'wa.me/'],
      ['TELEGRAM', 't.me/'],
    ];
    for (const [platform, expected] of cases) {
      fixture.componentInstance.startDraft(platform);
      expect(fixture.componentInstance.handlePrefix()).toBe(expected);
    }
  });

  it('reabrir um e-mail ja salvo devolve so o endereco', () => {
    const fixture = build([{ id: 'm1', platform: 'EMAIL', url: 'mailto:ana@example.com', position: 0 }]);

    press(fixture, '.dock-icon');

    expect(fixture.componentInstance.draft()?.handle).toBe('ana@example.com');
  });

  it('o mais vira X enquanto o seletor esta aberto', () => {
    const fixture = build();
    const add = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.dock-add')!;

    expect(add.classList.contains('open')).toBe(false);
    expect(add.getAttribute('aria-expanded')).toBe('false');

    press(fixture, '.dock-add');

    expect(add.classList.contains('open')).toBe(true);
    expect(add.getAttribute('aria-expanded')).toBe('true');
    expect(popOf(fixture)!.getAttribute('role')).toBe('dialog');
  });

  it('o icone da rede nao mostra mais o nome embaixo', () => {
    const fixture = build();
    press(fixture, '.dock-add');

    expect((fixture.nativeElement as HTMLElement).querySelector('.pop-net-name')).toBeNull();
  });

  it('esconde o mais quando chega no limite de redes', () => {
    const six: SavedSocialIcon[] = Array.from({ length: 6 }, (_, i) => ({
      id: `id-${i}`,
      platform: 'INSTAGRAM' as const,
      url: 'https://instagram.com/x',
      position: i,
    }));
    const fixture = build(six);
    expect((fixture.nativeElement as HTMLElement).querySelector('.dock-add')).toBeNull();
  });
});

describe('seletor preso ao botao', () => {
  it('nao usa a camada flutuante do navegador e nasce dentro da celula do botao', () => {
    const fixture = build();
    press(fixture, '.dock-add');

    const pop = popOf(fixture)!;
    expect(pop.hasAttribute('popover')).toBe(false);
    expect(pop.parentElement!.classList.contains('dock-cell')).toBe(true);
    expect(pop.parentElement!.querySelector('.dock-add')).not.toBeNull();
  });

  it('ao editar fica preso ao icone tocado', () => {
    const rows: SavedSocialIcon[] = [
      { id: 'a', platform: 'INSTAGRAM', url: 'https://instagram.com/a', position: 0 },
      { id: 'b', platform: 'TIKTOK', url: 'https://tiktok.com/@b', position: 1 },
    ];
    const fixture = build(rows);
    const icons = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.dock-icon');

    icons[1].click();
    fixture.detectChanges();

    const pop = popOf(fixture)!;
    expect(pop.parentElement).toBe(icons[1].parentElement);
    expect(icons[1].getAttribute('aria-expanded')).toBe('true');
    expect(fixture.componentInstance.draft()?.id).toBe('b');
  });

  it('no limite de redes o icone abre e o cancelar fecha', () => {
    const six: SavedSocialIcon[] = Array.from({ length: 6 }, (_, i) => ({
      id: `id-${i}`,
      platform: 'INSTAGRAM' as const,
      url: 'https://instagram.com/x',
      position: i,
    }));
    const fixture = build(six);

    press(fixture, '.dock-icon');
    expect(popOf(fixture)).not.toBeNull();
    press(fixture, '.pop-actions .chip.ghost');
    expect(popOf(fixture)).toBeNull();
  });

  it('tocar de novo no mesmo icone fecha', () => {
    const fixture = build([{ id: 'a', platform: 'INSTAGRAM', url: 'https://instagram.com/a', position: 0 }]);

    press(fixture, '.dock-icon');
    expect(popOf(fixture)).not.toBeNull();
    press(fixture, '.dock-icon');
    expect(popOf(fixture)).toBeNull();
    expect(fixture.componentInstance.draft()).toBeNull();
  });

  it('o botao abre e o mesmo botao fecha', () => {
    const fixture = build();

    press(fixture, '.dock-add');
    expect(fixture.componentInstance.open()).toBe(true);
    press(fixture, '.dock-add');
    expect(fixture.componentInstance.open()).toBe(false);
    expect(popOf(fixture)).toBeNull();
  });

  it('nao fecha com clique fora, Esc nem rolagem', () => {
    const fixture = build();
    press(fixture, '.dock-add');
    fixture.componentInstance.startDraft('INSTAGRAM');
    fixture.componentInstance.setHandle('garagemana');
    fixture.detectChanges();

    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    document.body.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    popOf(fixture)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.documentElement.dispatchEvent(new Event('scroll', { bubbles: true }));
    window.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();

    expect(fixture.componentInstance.open()).toBe(true);
    expect(popOf(fixture)).not.toBeNull();
    expect(fixture.componentInstance.draft()?.handle).toBe('garagemana');
  });

  it('fechar pelo botao apaga a rede escolhida', () => {
    const fixture = build();
    press(fixture, '.dock-add');
    fixture.componentInstance.startDraft('INSTAGRAM');
    fixture.detectChanges();
    press(fixture, '.dock-add');

    expect(fixture.componentInstance.draft()).toBeNull();
  });
});

describe('lado em que o seletor abre', () => {
  const innerHeight = window.innerHeight;
  const innerWidth = window.innerWidth;

  afterEach(() => {
    window.innerHeight = innerHeight;
    window.innerWidth = innerWidth;
  });

  it('abre abaixo do botao quando ha espaco na tela', () => {
    window.innerHeight = 768;
    window.innerWidth = 1024;
    const fixture = build();
    anchorAdd(fixture, rectAt(40, 400));
    press(fixture, '.dock-add');

    expect(fixture.componentInstance.popAbove()).toBe(false);
    expect(popOf(fixture)!.classList.contains('above')).toBe(false);
    expect(fixture.componentInstance.popShift()).toBe(0);
    expect(fixture.componentInstance.popMaxH()).toBeNull();
  });

  it('abre acima do botao quando ele esta muito embaixo', () => {
    window.innerHeight = 768;
    window.innerWidth = 1024;
    const fixture = build();
    anchorAdd(fixture, rectAt(690, 400));
    press(fixture, '.dock-add');

    expect(fixture.componentInstance.popAbove()).toBe(true);
    expect(popOf(fixture)!.classList.contains('above')).toBe(true);
  });

  it('sem espaco em nenhum lado fica do lado com mais espaco', () => {
    window.innerHeight = 300;
    window.innerWidth = 1024;
    const fixture = build();

    anchorAdd(fixture, rectAt(170, 400));
    press(fixture, '.dock-add');
    expect(fixture.componentInstance.popAbove()).toBe(true);
    press(fixture, '.dock-add');

    anchorAdd(fixture, rectAt(60, 400));
    press(fixture, '.dock-add');
    expect(fixture.componentInstance.popAbove()).toBe(false);
  });

  it('respeita o recorte do ancestral mesmo com a tela livre', () => {
    window.innerHeight = 2000;
    window.innerWidth = 1024;
    const fixture = build();
    clipHost(fixture, box(100, 700, 300, 700));
    anchorAdd(fixture, rectAt(560, 480));
    press(fixture, '.dock-add');

    expect(fixture.componentInstance.popAbove()).toBe(true);
    expect(fixture.componentInstance.popMaxH()).toBeNull();
  });

  it('limita a altura quando o ancestral nao deixa caber em nenhum lado', () => {
    window.innerHeight = 2000;
    window.innerWidth = 1024;
    const fixture = build();
    clipHost(fixture, box(100, 330, 300, 700));
    anchorAdd(fixture, rectAt(120, 480));
    press(fixture, '.dock-add');

    expect(fixture.componentInstance.popAbove()).toBe(false);
    expect(fixture.componentInstance.popMaxH()).toBe(330 - 166 - 14);
  });

  it('rolar a pagina nao recalcula nada', () => {
    window.innerHeight = 768;
    window.innerWidth = 1024;
    const fixture = build();
    const add = anchorAdd(fixture, rectAt(40, 400));
    press(fixture, '.dock-add');

    add.getBoundingClientRect = () => rectAt(700, 0);
    document.documentElement.dispatchEvent(new Event('scroll', { bubbles: true }));
    window.dispatchEvent(new Event('scroll'));

    expect(fixture.componentInstance.popAbove()).toBe(false);
    expect(fixture.componentInstance.popShift()).toBe(0);
  });

  it('reavalia o lado ao redimensionar a janela e para depois de fechar', () => {
    window.innerHeight = 768;
    window.innerWidth = 1024;
    const fixture = build();
    const add = anchorAdd(fixture, rectAt(40, 400));
    press(fixture, '.dock-add');
    expect(fixture.componentInstance.popAbove()).toBe(false);

    add.getBoundingClientRect = () => rectAt(700, 400);
    window.dispatchEvent(new Event('resize'));
    expect(fixture.componentInstance.popAbove()).toBe(true);

    press(fixture, '.dock-add');
    add.getBoundingClientRect = () => rectAt(40, 400);
    window.dispatchEvent(new Event('resize'));
    expect(fixture.componentInstance.popAbove()).toBe(true);
  });

  it('nao deixa o seletor cortar nas laterais do conteiner', () => {
    window.innerHeight = 768;
    window.innerWidth = 360;
    const fixture = build();

    anchorAdd(fixture, rectAt(40, 0));
    press(fixture, '.dock-add');
    expect(23 + fixture.componentInstance.popShift() - FALLBACK_W / 2).toBeGreaterThanOrEqual(POP_MARGIN);
    press(fixture, '.dock-add');

    anchorAdd(fixture, rectAt(40, 314));
    press(fixture, '.dock-add');
    expect(337 + fixture.componentInstance.popShift() + FALLBACK_W / 2).toBeLessThanOrEqual(360 - POP_MARGIN);
    press(fixture, '.dock-add');

    window.innerWidth = 1024;
    clipHost(fixture, box(0, 768, 300, 630));
    anchorAdd(fixture, rectAt(40, 560));
    press(fixture, '.dock-add');
    expect(583 + fixture.componentInstance.popShift() + FALLBACK_W / 2).toBeLessThanOrEqual(630 - POP_MARGIN);
    expect(fixture.componentInstance.popMaxW()).toBeNull();
  });

  it('estreita o seletor quando o conteiner e menor que ele', () => {
    window.innerHeight = 768;
    window.innerWidth = 1024;
    const fixture = build();
    clipHost(fixture, box(0, 768, 100, 340));
    anchorAdd(fixture, rectAt(40, 120));
    press(fixture, '.dock-add');

    expect(fixture.componentInstance.popMaxW()).toBe(240 - POP_MARGIN * 2);
  });
});
