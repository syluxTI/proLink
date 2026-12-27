import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { LinkEditor } from './link-editor';
import { MotionService } from '../../../core/motion/motion';

class StillMotion {
  readonly reducedMotion = () => true;
  readonly compact = () => false;
}

function build() {
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideHttpClient(),
      provideRouter([]),
      { provide: MotionService, useClass: StillMotion },
    ],
  });
  const fixture = TestBed.createComponent(LinkEditor);
  fixture.detectChanges();
  return fixture;
}

describe('LinkEditor', () => {
  it('abre o formulario ao escolher uma rede', async () => {
    const fixture = build();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('.sheet.picker')).not.toBeNull();
    expect(host.querySelector('.sheet.form-sheet')).toBeNull();

    const first = host.querySelector<HTMLButtonElement>('.platform');
    expect(first).not.toBeNull();
    first!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(host.querySelector('.sheet.form-sheet')).not.toBeNull();
    expect(fixture.componentInstance.platform()).not.toBeNull();
  });

  it('o seletor recua e continua montado atras do formulario', async () => {
    const fixture = build();
    const host = fixture.nativeElement as HTMLElement;

    host.querySelector<HTMLButtonElement>('.platform')!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const picker = host.querySelector('.sheet.picker');
    expect(picker).not.toBeNull();
    expect(picker!.classList.contains('stacked')).toBe(true);
    expect(fixture.componentInstance.stacked()).toBe(true);
  });

  it('tocar fora do formulario volta para a lista em vez de fechar tudo', async () => {
    const fixture = build();
    const host = fixture.nativeElement as HTMLElement;
    let closed = 0;
    fixture.componentInstance.cancel.subscribe(() => (closed += 1));

    host.querySelector<HTMLButtonElement>('.platform')!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    host.querySelector<HTMLElement>('.back-scrim')!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance.platform()).toBeNull();
    expect(host.querySelector('.sheet.form-sheet')).toBeNull();
    expect(closed).toBe(0);
  });

  it('o scrim de fora fecha o editor quando nada foi escolhido', async () => {
    const fixture = build();
    const host = fixture.nativeElement as HTMLElement;
    let closed = 0;
    fixture.componentInstance.cancel.subscribe(() => (closed += 1));

    host.querySelector<HTMLElement>('.scrim')!.click();
    await fixture.whenStable();

    expect(closed).toBe(1);
  });
});
