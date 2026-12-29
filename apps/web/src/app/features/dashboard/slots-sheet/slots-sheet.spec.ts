import { Component, provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { MotionService } from '../../../core/motion/motion';
import { RECEDE_CLASS, recedeAmount } from '../../../core/motion/page-recede';
import { SCROLL_LOCK_CLASS } from '../../../core/motion/scroll-lock';
import { SlotsSheet } from './slots-sheet';

@Component({
  imports: [SlotsSheet],
  template: `
    @if (open()) {
      <app-slots-sheet #sheet (close)="open.set(false)"><button class="inside" (click)="sheet.dismiss()">fechar</button></app-slots-sheet>
    }
  `,
})
class Host {
  readonly open = signal(true);
}

function mount(reduced: boolean) {
  TestBed.configureTestingModule({
    providers: [provideZonelessChangeDetection(), { provide: MotionService, useValue: { reducedMotion: () => reduced } }],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  return fixture;
}

describe('SlotsSheet', () => {
  it('mostra o conteúdo dentro do modal, sem botão de fechar próprio, e trava o scroll', async () => {
    const fixture = mount(true);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.sheet .body .inside')).not.toBeNull();
    expect(root.querySelector('.sheet .foot')).toBeNull();
    expect(root.querySelector('.sheet .close')).toBeNull();
    expect(document.body.classList.contains(SCROLL_LOCK_CLASS)).toBe(true);
  });

  it('o fechar de dentro do conteúdo remove o modal e libera o scroll', async () => {
    const fixture = mount(true);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    root.querySelector<HTMLButtonElement>('.inside')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.querySelector('app-slots-sheet')).toBeNull();
    expect(document.body.classList.contains(SCROLL_LOCK_CLASS)).toBe(false);
    expect(document.documentElement.classList.contains(RECEDE_CLASS)).toBe(false);
  });

  it('com animação, a página recua ao abrir e volta ao destruir', async () => {
    const fixture = mount(false);
    await fixture.whenStable();
    expect(document.documentElement.classList.contains(RECEDE_CLASS)).toBe(true);
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.documentElement.classList.contains(RECEDE_CLASS)).toBe(false);
  });
});

describe('recedeAmount', () => {
  it('acompanha o arrasto: inteiro parado, zero com a folha toda embaixo', () => {
    expect(recedeAmount(0)).toBe(1);
    expect(recedeAmount(0.25)).toBe(0.75);
    expect(recedeAmount(1)).toBe(0);
    expect(recedeAmount(3)).toBe(0);
  });
});
