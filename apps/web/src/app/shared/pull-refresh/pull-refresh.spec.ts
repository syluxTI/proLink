import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { PULL_TRIGGER_PX, pullDistance, pullProgress } from '../../core/motion/pull';
import { PullRefresh } from './pull-refresh';

describe('pull-to-refresh — progresso', () => {
  it('não avança sem arrasto para baixo', () => {
    expect(pullProgress(0)).toBe(0);
    expect(pullProgress(-40)).toBe(0);
  });

  it('cresce com o arrasto e para em 1', () => {
    expect(pullProgress(PULL_TRIGGER_PX)).toBe(0.5);
    expect(pullProgress(PULL_TRIGGER_PX * 2)).toBe(1);
    expect(pullProgress(5000)).toBe(1);
    expect(pullDistance(5000)).toBe(150);
  });
});

describe('PullRefresh', () => {
  function touch(type: string, y: number): void {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [{ clientX: 100, clientY: y }] });
    document.body.dispatchEvent(event);
  }

  it('a logo começa só com contorno e enche de baixo para cima conforme o arrasto', async () => {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(PullRefresh);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const rect = (): SVGRectElement => host.querySelector('clipPath rect')!;
    expect(rect().getAttribute('height')).toBe('0');
    expect(host.classList.contains('on')).toBe(false);

    touch('touchstart', 100);
    touch('touchmove', 120);
    touch('touchmove', 120 + PULL_TRIGGER_PX);
    fixture.detectChanges();
    expect(host.classList.contains('on')).toBe(true);
    expect(rect().getAttribute('height')).toBe('12');
    expect(rect().getAttribute('y')).toBe('14');

    touch('touchend', 0);
    fixture.detectChanges();
    expect(rect().getAttribute('height')).toBe('0');
    expect(fixture.componentInstance.refreshing()).toBe(false);
  });
});
