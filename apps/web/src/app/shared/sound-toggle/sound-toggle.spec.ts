import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { SoundToggle } from './sound-toggle';
import { I18nService } from '../../core/i18n/i18n.service';
import { MotionService } from '../../core/motion/motion';

const LABELS: Record<string, string> = {
  'trailer.sound.mute': 'Silenciar o trailer',
  'trailer.sound.unmute': 'Ligar o som do trailer',
};

class FakeI18n {
  readonly t = (key: string): string => LABELS[key] ?? key;
}

class StillMotion {
  readonly reducedMotion = () => true;
  readonly compact = () => false;
}

function build(muted = true, busy = false): ComponentFixture<SoundToggle> {
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: I18nService, useClass: FakeI18n },
      { provide: MotionService, useClass: StillMotion },
    ],
  });
  const fixture = TestBed.createComponent(SoundToggle);
  fixture.componentRef.setInput('muted', muted);
  fixture.componentRef.setInput('busy', busy);
  fixture.detectChanges();
  return fixture;
}

function button(fixture: ComponentFixture<SoundToggle>): HTMLButtonElement {
  const found = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button.toggle');
  expect(found).not.toBeNull();
  return found!;
}

describe('botao de som do trailer', () => {
  it('aria-pressed acompanha o estado de mudo', () => {
    const fixture = build(true);
    expect(button(fixture).getAttribute('aria-pressed')).toBe('true');

    fixture.componentRef.setInput('muted', false);
    fixture.detectChanges();
    expect(button(fixture).getAttribute('aria-pressed')).toBe('false');
  });

  it('o rotulo acessivel troca de chave conforme o estado', () => {
    const fixture = build(true);
    expect(button(fixture).getAttribute('aria-label')).toBe(LABELS['trailer.sound.unmute']);
    expect(button(fixture).getAttribute('title')).toBe(LABELS['trailer.sound.unmute']);

    fixture.componentRef.setInput('muted', false);
    fixture.detectChanges();
    expect(button(fixture).getAttribute('aria-label')).toBe(LABELS['trailer.sound.mute']);
    expect(button(fixture).getAttribute('title')).toBe(LABELS['trailer.sound.mute']);
  });

  it('o clique emite toggled uma unica vez', () => {
    const fixture = build(false);
    let hits = 0;
    fixture.componentInstance.toggled.subscribe(() => (hits += 1));

    button(fixture).click();

    expect(hits).toBe(1);
  });

  it('o clique nao emite nada enquanto esta ocupado', () => {
    const fixture = build(true, true);
    let hits = 0;
    fixture.componentInstance.toggled.subscribe(() => (hits += 1));

    const target = button(fixture);
    expect(target.disabled).toBe(true);
    target.click();
    fixture.componentInstance.tap(new MouseEvent('click', { detail: 1 }));

    expect(hits).toBe(0);
  });

  it('monta e troca de estado com movimento reduzido sem erro', () => {
    const fixture = build(true);
    const glyph = (fixture.nativeElement as HTMLElement).querySelector('.glyph');
    expect(glyph).not.toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.wave')).toHaveLength(3);
    expect((fixture.nativeElement as HTMLElement).querySelector('.slash')).not.toBeNull();

    expect(() => {
      fixture.componentRef.setInput('muted', false);
      fixture.detectChanges();
      fixture.componentRef.setInput('muted', true);
      fixture.detectChanges();
    }).not.toThrow();
  });
});
