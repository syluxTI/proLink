import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { AvatarOverlays, avatarInitials, type AvatarAction } from './avatar-actions';
import { ImagePicker } from '../image-picker/image-picker';

function build(mode: AvatarAction | null, avatarUrl: string | null = 'https://cdn.example/ana.jpg'): ComponentFixture<AvatarOverlays> {
  TestBed.configureTestingModule({
    providers: [provideZonelessChangeDetection(), provideHttpClient(), provideRouter([])],
  });
  const fixture = TestBed.createComponent(AvatarOverlays);
  fixture.componentRef.setInput('displayName', 'Garagem Ana');
  fixture.componentRef.setInput('avatarUrl', avatarUrl);
  fixture.componentRef.setInput('mode', mode);
  fixture.detectChanges();
  return fixture;
}

function el(fixture: ComponentFixture<AvatarOverlays>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

describe('janelas da foto de perfil', () => {
  it('as iniciais saem do nome ou do email', () => {
    expect(avatarInitials('Garagem Ana', '')).toBe('GA');
    expect(avatarInitials('', 'ana.souza@example.com')).toBe('AS');
    expect(avatarInitials('', '')).toBe('·');
  });

  it('fechada nao mostra nada', () => {
    expect(el(build(null)).querySelector('.avatar-modal')).toBeNull();
  });

  it('ver mostra a foto e o nome', () => {
    const fixture = build('view');
    expect(el(fixture).querySelector('.avatar-modal.viewer img')!.getAttribute('src')).toBe('https://cdn.example/ana.jpg');
    expect(el(fixture).querySelector('figcaption')!.textContent).toContain('Garagem Ana');
  });

  it('ver sem foto mostra as iniciais', () => {
    const fixture = build('view', null);
    expect(el(fixture).querySelector('.avatar.initials.big')!.textContent).toContain('GA');
  });

  it('o fundo fecha a janela', () => {
    const fixture = build('view');
    el(fixture).querySelector<HTMLButtonElement>('.modal-scrim')!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.mode()).toBeNull();
    expect(el(fixture).querySelector('.avatar-modal')).toBeNull();
  });

  it('editar repassa a foto escolhida e fecha em concluir', () => {
    const fixture = build('edit');
    const seen: (string | null)[] = [];
    fixture.componentInstance.avatarChange.subscribe((value) => seen.push(value));

    const picker = fixture.debugElement.query((node) => node.componentInstance instanceof ImagePicker);
    (picker.componentInstance as ImagePicker).valueChange.emit('https://cdn.example/nova.jpg');
    (picker.componentInstance as ImagePicker).valueChange.emit(null);
    expect(seen).toEqual(['https://cdn.example/nova.jpg', null]);

    el(fixture).querySelector<HTMLButtonElement>('.btn.wide')!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.mode()).toBeNull();
  });
});
