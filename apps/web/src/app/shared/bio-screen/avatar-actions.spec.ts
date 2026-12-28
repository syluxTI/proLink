import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { BioScreen, type BioData } from './bio-screen';
import { SocialIconsService } from '../../core/api/social-icons.service';
import { defaultLayout } from '../../core/layout/page-layout';
import { defaultBackground } from '../../core/api/trailer.types';
import { MotionService } from '../../core/motion/motion';
import type { AvatarAction } from '../avatar-actions/avatar-actions';

class StillMotion {
  readonly reducedMotion = () => true;
  readonly compact = () => false;
}

function data(avatarUrl: string | null): BioData {
  return {
    username: 'garagemana',
    displayName: 'Garagem Ana',
    headline: null,
    bio: null,
    avatarUrl,
    theme: 'DARK',
    accentColor: '#0066FF',
    background: defaultBackground('#0066FF'),
    layout: defaultLayout('#0066FF'),
    links: [],
    socialIcons: [],
  };
}

function build(editable: boolean, avatarUrl: string | null = 'https://cdn.example/ana.jpg'): ComponentFixture<BioScreen> {
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideHttpClient(),
      provideRouter([]),
      { provide: MotionService, useClass: StillMotion },
      { provide: SocialIconsService, useValue: {} },
    ],
  });
  const fixture = TestBed.createComponent(BioScreen);
  fixture.componentRef.setInput('data', data(avatarUrl));
  fixture.componentRef.setInput('editable', editable);
  fixture.detectChanges();
  return fixture;
}

function el(fixture: ComponentFixture<BioScreen>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

describe('avatar da tela em edicao abre ver e editar', () => {
  it('quem so visita ve a foto sem botao', () => {
    const fixture = build(false);
    expect(el(fixture).querySelector('.avatar-btn')).toBeNull();
    expect(el(fixture).querySelector('img.avatar')).not.toBeNull();
  });

  it('em edicao a foto vira botao com rotulo e sem menu aberto', () => {
    const fixture = build(true);
    const button = el(fixture).querySelector<HTMLButtonElement>('.avatar-btn');
    expect(button).not.toBeNull();
    expect(button!.getAttribute('aria-label')).toBeTruthy();
    expect(button!.getAttribute('aria-expanded')).toBe('false');
    expect(button!.querySelector('img.avatar')).not.toBeNull();
    expect(el(fixture).querySelector('.avatar-menu')).toBeNull();
  });

  it('clicar na foto abre o menu com duas opcoes', () => {
    const fixture = build(true);
    el(fixture).querySelector<HTMLButtonElement>('.avatar-btn')!.click();
    fixture.detectChanges();
    expect(el(fixture).querySelectorAll('.avatar-menu [role="menuitem"]').length).toBe(2);
    expect(el(fixture).querySelector('.avatar-btn')!.getAttribute('aria-expanded')).toBe('true');
  });

  it('cada opcao avisa o painel e fecha o menu', () => {
    const fixture = build(true);
    const seen: AvatarAction[] = [];
    fixture.componentInstance.avatarAction.subscribe((action) => seen.push(action));

    for (const index of [0, 1]) {
      el(fixture).querySelector<HTMLButtonElement>('.avatar-btn')!.click();
      fixture.detectChanges();
      el(fixture).querySelectorAll<HTMLButtonElement>('.avatar-menu [role="menuitem"]')[index].click();
      fixture.detectChanges();
      expect(el(fixture).querySelector('.avatar-menu')).toBeNull();
    }

    expect(seen).toEqual(['view', 'edit']);
  });

  it('sem foto as iniciais tambem abrem o menu', () => {
    const fixture = build(true, null);
    const button = el(fixture).querySelector<HTMLButtonElement>('.avatar-btn')!;
    expect(button.querySelector('.avatar.placeholder')).not.toBeNull();
    button.click();
    fixture.detectChanges();
    expect(el(fixture).querySelector('.avatar-menu')).not.toBeNull();
  });

  it('clicar fora ou apertar escape fecha o menu', () => {
    const fixture = build(true);
    document.body.appendChild(fixture.nativeElement as HTMLElement);
    const button = el(fixture).querySelector<HTMLButtonElement>('.avatar-btn')!;

    button.click();
    fixture.detectChanges();
    document.body.click();
    fixture.detectChanges();
    expect(el(fixture).querySelector('.avatar-menu')).toBeNull();

    button.click();
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(el(fixture).querySelector('.avatar-menu')).toBeNull();
  });
});
