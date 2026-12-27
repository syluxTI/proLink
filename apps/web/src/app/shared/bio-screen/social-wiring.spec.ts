import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { BioScreen, type BioData } from './bio-screen';
import { SocialDock } from '../social-dock/social-dock';
import { SocialIconsService, type SocialIconPayload } from '../../core/api/social-icons.service';
import { defaultLayout } from '../../core/layout/page-layout';
import { defaultBackground } from '../../core/api/trailer.types';
import { MotionService } from '../../core/motion/motion';
import type { SavedSocialIcon } from '../../core/api/api.types';

class StillMotion {
  readonly reducedMotion = () => true;
  readonly compact = () => false;
}

class FakeApi {
  rows: SavedSocialIcon[] = [];

  create(payload: SocialIconPayload): Promise<SavedSocialIcon[]> {
    this.rows = [...this.rows, { id: 'novo', platform: payload.platform, url: payload.url, position: this.rows.length }];
    return Promise.resolve(this.rows);
  }

  update(): Promise<SavedSocialIcon[]> {
    return Promise.resolve(this.rows);
  }

  remove(): Promise<SavedSocialIcon[]> {
    return Promise.resolve(this.rows);
  }

  reorder(): Promise<SavedSocialIcon[]> {
    return Promise.resolve(this.rows);
  }
}

let api: FakeApi;

function data(socialIcons: SavedSocialIcon[] = []): BioData {
  return {
    username: 'garagemana',
    displayName: 'Garagem Ana',
    headline: null,
    bio: null,
    avatarUrl: null,
    theme: 'DARK',
    accentColor: '#0066FF',
    background: defaultBackground('#0066FF'),
    layout: defaultLayout('#0066FF'),
    links: [],
    socialIcons,
  };
}

function build(editable: boolean, socialIcons: SavedSocialIcon[] = []): ComponentFixture<BioScreen> {
  api = new FakeApi();
  api.rows = [...socialIcons];
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideHttpClient(),
      provideRouter([]),
      { provide: MotionService, useClass: StillMotion },
      { provide: SocialIconsService, useValue: api },
    ],
  });
  const fixture = TestBed.createComponent(BioScreen);
  fixture.componentRef.setInput('data', data(socialIcons));
  fixture.componentRef.setInput('editable', editable);
  fixture.detectChanges();
  return fixture;
}

function dockOf(fixture: ComponentFixture<BioScreen>): SocialDock {
  const dock = fixture.debugElement.query((el) => el.componentInstance instanceof SocialDock);
  if (!dock) throw new Error('dock nao montado');
  return dock.componentInstance as SocialDock;
}

describe('rede adicionada no dock chega ao painel', () => {
  it('o dock aparece quando a tela esta em edicao', () => {
    const fixture = build(true);
    expect((fixture.nativeElement as HTMLElement).querySelector('.dock-add')).not.toBeNull();
  });

  it('o dock nao aparece para quem so visita', () => {
    const fixture = build(false);
    expect((fixture.nativeElement as HTMLElement).querySelector('.dock-add')).toBeNull();
  });

  it('adicionar uma rede devolve a lista gravada', async () => {
    const fixture = build(true);
    let saved: SavedSocialIcon[] | null = null;
    fixture.componentInstance.iconsSaved.subscribe((value) => (saved = value));

    const dock = dockOf(fixture);
    dock.startDraft('INSTAGRAM');
    dock.setHandle('garagemana');
    await dock.commitDraft();

    expect(saved).toEqual([{ id: 'novo', platform: 'INSTAGRAM', url: 'https://instagram.com/garagemana', position: 0 }]);
  });

  it('a rede gravada aparece como link para quem visita', () => {
    const fixture = build(false, [{ id: 'abc', platform: 'INSTAGRAM', url: 'https://instagram.com/garagemana', position: 0 }]);

    const anchor = (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>('.social-row a.social');
    expect(anchor).not.toBeNull();
    expect(anchor!.getAttribute('href')).toBe('https://instagram.com/garagemana');
    expect(anchor!.getAttribute('target')).toBe('_blank');
  });

  it('sem nenhuma rede gravada a fileira nao aparece para quem visita', () => {
    const fixture = build(false);
    expect((fixture.nativeElement as HTMLElement).querySelector('.social-row a.social')).toBeNull();
  });
});
