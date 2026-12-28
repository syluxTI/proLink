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

class LiveMotion {
  readonly reducedMotion = () => false;
  readonly compact = () => false;
}

const HEIGHT = 500;

function pointer(target: Element, y: number): PointerEvent {
  return {
    clientX: 160,
    clientY: y,
    button: 0,
    pointerId: 1,
    cancelable: false,
    target,
    currentTarget: target,
    preventDefault: () => undefined,
    stopPropagation: () => undefined,
  } as unknown as PointerEvent;
}

function touch(target: Element, y: number, prevented: { count: number }): TouchEvent {
  return {
    touches: [{ clientX: 160, clientY: y }],
    target,
    cancelable: true,
    preventDefault: () => (prevented.count += 1),
  } as unknown as TouchEvent;
}

function measure(sheet: HTMLElement, scrollTop = 0): void {
  sheet.getBoundingClientRect = () => ({ height: HEIGHT, width: 320, top: 0, left: 0, right: 320, bottom: HEIGHT, x: 0, y: 0, toJSON: () => ({}) });
  Object.defineProperty(sheet, 'scrollTop', { value: scrollTop, writable: true });
  Object.defineProperty(sheet, 'scrollHeight', { value: HEIGHT * 3, writable: true });
  Object.defineProperty(sheet, 'clientHeight', { value: HEIGHT, writable: true });
}

function build(motion: new () => unknown = StillMotion) {
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      provideHttpClient(),
      provideRouter([]),
      { provide: MotionService, useClass: motion },
    ],
  });
  const fixture = TestBed.createComponent(LinkEditor);
  fixture.detectChanges();
  return fixture;
}

describe('LinkEditor', () => {
  it('abre direto no formulario da rede pedida', async () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideRouter([]), { provide: MotionService, useClass: StillMotion }],
    });
    const fixture = TestBed.createComponent(LinkEditor);
    fixture.componentRef.setInput('preset', 'YOUTUBE');
    fixture.detectChanges();
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;

    expect(fixture.componentInstance.platform()).toBe('YOUTUBE');
    expect(host.querySelector('.sheet.form-sheet')).not.toBeNull();
  });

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

  it('o titulo do seletor faz parte da zona de arrasto', () => {
    const fixture = build();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('.sheet.picker .topbar .handle')).not.toBeNull();
    expect(host.querySelector('.sheet.picker .topbar h2')).not.toBeNull();
  });

  it('arrastar o titulo para baixo fecha o editor', () => {
    const fixture = build(LiveMotion);
    const component = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;
    let dismissed = 0;
    component.dismiss = () => (dismissed += 1);

    const sheet = host.querySelector<HTMLElement>('.sheet.picker')!;
    measure(sheet);
    const title = sheet.querySelector<HTMLElement>('.topbar h2')!;

    component.handleDown(pointer(title, 100));
    component.handleMove(pointer(title, 100 + HEIGHT * 0.5));
    component.handleUp(pointer(title, 100 + HEIGHT * 0.5));

    expect(dismissed).toBe(1);
  });

  it('arrastar o titulo para cima nao fecha', () => {
    const fixture = build(LiveMotion);
    const component = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;
    let dismissed = 0;
    component.dismiss = () => (dismissed += 1);

    const sheet = host.querySelector<HTMLElement>('.sheet.picker')!;
    measure(sheet);
    const title = sheet.querySelector<HTMLElement>('.topbar h2')!;

    component.handleDown(pointer(title, 300));
    component.handleMove(pointer(title, 120));
    component.handleUp(pointer(title, 120));

    expect(dismissed).toBe(0);
  });

  it('arrastar a lista para baixo com a rolagem no topo fecha o editor', () => {
    const fixture = build(LiveMotion);
    const component = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;
    let dismissed = 0;
    component.dismiss = () => (dismissed += 1);

    const sheet = host.querySelector<HTMLElement>('.sheet.picker')!;
    measure(sheet);
    const item = sheet.querySelector<HTMLElement>('.platform')!;

    component.drag.down(pointer(item, 100));
    component.drag.move(pointer(item, 120));
    component.drag.move(pointer(item, 100 + HEIGHT * 0.5));
    component.drag.up(pointer(item, 100 + HEIGHT * 0.5));

    expect(dismissed).toBe(1);
  });

  it('com a lista rolada, arrastar para baixo nao fecha', () => {
    const fixture = build(LiveMotion);
    const component = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;
    let dismissed = 0;
    component.dismiss = () => (dismissed += 1);

    const sheet = host.querySelector<HTMLElement>('.sheet.picker')!;
    measure(sheet, 80);
    const item = sheet.querySelector<HTMLElement>('.platform')!;

    component.drag.down(pointer(item, 100));
    component.drag.move(pointer(item, 120));
    component.drag.move(pointer(item, 100 + HEIGHT * 0.5));
    component.drag.up(pointer(item, 100 + HEIGHT * 0.5));

    expect(dismissed).toBe(0);
  });

  it('o toque descendo a partir do topo da lista segura a rolagem para o arrasto', () => {
    const fixture = build(LiveMotion);
    const component = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;

    const sheet = host.querySelector<HTMLElement>('.sheet.picker')!;
    measure(sheet);
    const item = sheet.querySelector<HTMLElement>('.platform')!;
    const prevented = { count: 0 };

    component.touchStart(touch(item, 100, prevented));
    component.touchMove(touch(item, 130, prevented));
    expect(prevented.count).toBe(1);

    component.touchEnd();
    component.touchStart(touch(item, 300, prevented));
    component.touchMove(touch(item, 260, prevented));
    expect(prevented.count).toBe(1);
  });

  it('com a lista rolada, o toque deixa a rolagem seguir', () => {
    const fixture = build(LiveMotion);
    const component = fixture.componentInstance;
    const host = fixture.nativeElement as HTMLElement;

    const sheet = host.querySelector<HTMLElement>('.sheet.picker')!;
    measure(sheet, 80);
    const item = sheet.querySelector<HTMLElement>('.platform')!;
    const prevented = { count: 0 };

    component.touchStart(touch(item, 100, prevented));
    component.touchMove(touch(item, 130, prevented));

    expect(prevented.count).toBe(0);
  });
});
