import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { BioScreen, type BioData } from './bio-screen';
import { defaultLayout, type MediaSlot } from '../../core/layout/page-layout';
import { defaultBackground } from '../../core/api/trailer.types';
import { MotionService } from '../../core/motion/motion';

class StillMotion {
  readonly reducedMotion = () => true;
  readonly compact = () => false;
}

function data(): BioData {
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
    socialIcons: [],
  };
}

function build(editable: boolean): ComponentFixture<BioScreen> {
  TestBed.configureTestingModule({
    providers: [provideZonelessChangeDetection(), provideHttpClient(), provideRouter([]), { provide: MotionService, useClass: StillMotion }],
  });
  const fixture = TestBed.createComponent(BioScreen);
  fixture.componentRef.setInput('data', data());
  fixture.componentRef.setInput('editable', editable);
  fixture.detectChanges();
  return fixture;
}

describe('conteudo principal da rede sem redes adicionadas', () => {
  it('o espaco aparece na edicao mesmo com zero redes', () => {
    const fixture = build(true);
    const picked: MediaSlot[] = [];
    fixture.componentInstance.slotPick.subscribe((slot) => picked.push(slot));

    const slot = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.slots .slot');
    expect(slot).not.toBeNull();
    slot!.click();

    expect(picked).toHaveLength(1);
  });

  it('o espaco vazio continua escondido para quem visita', () => {
    const fixture = build(false);
    expect((fixture.nativeElement as HTMLElement).querySelector('.slots .slot')).toBeNull();
  });
});
