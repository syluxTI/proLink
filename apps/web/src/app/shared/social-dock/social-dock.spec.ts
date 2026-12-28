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

const POP_GAP = 6;
const POP_MARGIN = 12;
const FALLBACK_W = 272;
const FALLBACK_H = 240;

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

  it('cancelar nao chama a api', () => {
    const fixture = build();

    press(fixture, '.dock-add');
    fixture.componentInstance.startDraft('INSTAGRAM');
    fixture.componentInstance.setHandle('garagemana');
    fixture.componentInstance.cancelDraft();
    fixture.detectChanges();

    expect(api.created).toHaveLength(0);
    expect(fixture.componentInstance.draft()).toBeNull();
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

    fixture.componentInstance.open.set(true);
    fixture.detectChanges();

    expect(add.classList.contains('open')).toBe(true);
    expect(add.getAttribute('aria-expanded')).toBe('true');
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

describe('posicao do popover em relacao ao botao', () => {
  const innerHeight = window.innerHeight;
  const innerWidth = window.innerWidth;

  afterEach(() => {
    window.innerHeight = innerHeight;
    window.innerWidth = innerWidth;
  });

  it('abre colado abaixo do botao quando ha espaco na tela', () => {
    window.innerHeight = 768;
    window.innerWidth = 1024;
    const fixture = build();
    const rect = rectAt(40, 400);
    anchorAdd(fixture, rect);
    press(fixture, '.dock-add');

    expect(fixture.componentInstance.popAbove()).toBe(false);
    expect(fixture.componentInstance.popY()).toBe(rect.bottom + POP_GAP);
    expect(fixture.componentInstance.popX()).toBe(Math.round(rect.left + rect.width / 2));
  });

  it('abre colado acima do botao quando nao cabe abaixo', () => {
    window.innerHeight = 768;
    window.innerWidth = 1024;
    const fixture = build();
    const rect = rectAt(600, 400);
    anchorAdd(fixture, rect);
    press(fixture, '.dock-add');

    expect(fixture.componentInstance.popAbove()).toBe(true);
    expect(fixture.componentInstance.popY()).toBe(rect.top - POP_GAP - FALLBACK_H);
  });

  it('sem espaco em nenhum lado fica do lado com mais espaco', () => {
    window.innerHeight = 400;
    window.innerWidth = 1024;
    const fixture = build();

    anchorAdd(fixture, rectAt(250, 400));
    press(fixture, '.dock-add');
    expect(fixture.componentInstance.popAbove()).toBe(true);
    fixture.componentInstance.closePop();

    anchorAdd(fixture, rectAt(100, 400));
    press(fixture, '.dock-add');
    expect(fixture.componentInstance.popAbove()).toBe(false);
  });

  it('segue o botao ao rolar sem trocar de lado e so troca ao redimensionar', () => {
    window.innerHeight = 768;
    window.innerWidth = 1024;
    const fixture = build();
    const add = anchorAdd(fixture, rectAt(40, 400));
    press(fixture, '.dock-add');
    expect(fixture.componentInstance.popAbove()).toBe(false);
    const before = fixture.componentInstance.popY();

    add.getBoundingClientRect = () => rectAt(650, 400);
    document.documentElement.dispatchEvent(new Event('scroll', { bubbles: true }));
    expect(fixture.componentInstance.popAbove()).toBe(false);
    expect(fixture.componentInstance.popY()).not.toBe(before);
    expect(fixture.componentInstance.popY()).toBe(650 + 46 + POP_GAP);

    window.dispatchEvent(new Event('resize'));
    expect(fixture.componentInstance.popAbove()).toBe(true);
    expect(fixture.componentInstance.popY()).toBe(650 - POP_GAP - FALLBACK_H);
  });

  it('para de acompanhar a tela depois de fechar', () => {
    window.innerHeight = 768;
    window.innerWidth = 1024;
    const fixture = build();
    const add = anchorAdd(fixture, rectAt(40, 400));
    press(fixture, '.dock-add');
    fixture.componentInstance.closePop();
    const before = fixture.componentInstance.popY();

    add.getBoundingClientRect = () => rectAt(650, 400);
    window.dispatchEvent(new Event('resize'));
    document.documentElement.dispatchEvent(new Event('scroll', { bubbles: true }));
    expect(fixture.componentInstance.popY()).toBe(before);
  });

  it('nao deixa o popover cortar nas laterais', () => {
    window.innerHeight = 768;
    window.innerWidth = 360;
    const fixture = build();

    anchorAdd(fixture, rectAt(40, 0));
    press(fixture, '.dock-add');
    expect(fixture.componentInstance.popX() - FALLBACK_W / 2).toBeGreaterThanOrEqual(POP_MARGIN);
    fixture.componentInstance.closePop();

    anchorAdd(fixture, rectAt(40, 314));
    press(fixture, '.dock-add');
    expect(fixture.componentInstance.popX() + FALLBACK_W / 2).toBeLessThanOrEqual(360 - POP_MARGIN);
  });
});
