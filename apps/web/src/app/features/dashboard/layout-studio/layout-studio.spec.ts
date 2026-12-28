import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { LayoutStudio } from './layout-studio';
import type { Platform, PublicLink } from '../../../core/api/api.types';
import { defaultBackground } from '../../../core/api/trailer.types';
import { defaultLayout, type MediaSlot, type PageLayout } from '../../../core/layout/page-layout';
import { PLATFORM_LIST } from '../../../core/platforms/platforms';

function layoutWith(part: Partial<MediaSlot> = {}): PageLayout {
  const layout = defaultLayout('#0066FF');
  return { ...layout, slots: [{ ...layout.slots[0]!, id: 'slot-1', ...part }] };
}

function build(layout: PageLayout, taken: Platform[] = [], links: PublicLink[] = []): ComponentFixture<LayoutStudio> {
  TestBed.configureTestingModule({
    providers: [provideZonelessChangeDetection(), provideHttpClient(), provideRouter([])],
  });
  const fixture = TestBed.createComponent(LayoutStudio);
  fixture.componentRef.setInput('sections', 'slots');
  fixture.componentRef.setInput('layout', layout);
  fixture.componentRef.setInput('background', defaultBackground('#0066FF'));
  fixture.componentRef.setInput('links', links);
  fixture.componentRef.setInput('taken', taken);
  fixture.componentRef.setInput('focusSlot', 'slot-1');
  fixture.detectChanges();
  return fixture;
}

function networks(fixture: ComponentFixture<LayoutStudio>): string[] {
  const host = fixture.nativeElement as HTMLElement;
  return Array.from(host.querySelectorAll<HTMLButtonElement>('.net')).map((item) => item.getAttribute('aria-label') ?? '');
}

function nameOf(platform: Platform): string {
  return PLATFORM_LIST.find((item) => item.key === platform)!.name;
}

describe('LayoutStudio — arte da rede social', () => {
  it('fica disponivel sem nenhuma rede adicionada', async () => {
    const fixture = build(layoutWith());
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('.slot-card')).not.toBeNull();
    expect(host.querySelectorAll('.chip')).toHaveLength(3);
    expect(networks(fixture)).toHaveLength(PLATFORM_LIST.length);
  });

  it('oferece envio de video e de arte sem depender de links', async () => {
    const fixture = build(layoutWith({ source: 'VIDEO' }));
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('app-image-picker')).not.toBeNull();
  });

  it('tira das opcoes as redes que ja estao na pagina e reage a mudancas', async () => {
    const fixture = build(layoutWith(), ['INSTAGRAM']);
    await fixture.whenStable();

    expect(networks(fixture)).not.toContain(nameOf('INSTAGRAM'));
    expect(networks(fixture)).toContain(nameOf('TIKTOK'));

    fixture.componentRef.setInput('taken', ['INSTAGRAM', 'TIKTOK']);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(networks(fixture)).not.toContain(nameOf('TIKTOK'));

    fixture.componentRef.setInput('taken', []);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(networks(fixture)).toContain(nameOf('INSTAGRAM'));
    expect(networks(fixture)).toContain(nameOf('TIKTOK'));
  });

  it('pede o trailer de IA para a rede escolhida mesmo sem link', async () => {
    const fixture = build(layoutWith({ source: 'AI', platform: 'YOUTUBE' }));
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const asked: MediaSlot[] = [];
    fixture.componentInstance.generate.subscribe((slot) => asked.push(slot));

    const button = host.querySelector<HTMLButtonElement>('.slot-body .btn-glass');
    expect(button).not.toBeNull();
    expect(button!.disabled).toBe(false);
    button!.click();

    expect(asked.map((slot) => slot.platform)).toEqual(['YOUTUBE']);
  });

  it('o botao de IA espera a escolha da rede', async () => {
    const fixture = build(layoutWith({ source: 'AI', platform: null }));
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector<HTMLButtonElement>('.slot-body .btn-glass')!.disabled).toBe(true);
  });
});
