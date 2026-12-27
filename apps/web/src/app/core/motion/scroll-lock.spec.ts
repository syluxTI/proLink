import { TestBed } from '@angular/core/testing';
import { SCROLL_LOCK_CLASS, ScrollLockService } from './scroll-lock';

describe('ScrollLockService', () => {
  let service: ScrollLockService;

  beforeEach(() => {
    document.body.className = '';
    document.body.style.top = '';
    TestBed.configureTestingModule({});
    service = TestBed.inject(ScrollLockService);
  });

  afterEach(() => {
    service.reset();
    document.body.className = '';
    document.body.style.top = '';
  });

  it('trava o body no primeiro lock', () => {
    service.lock();
    expect(document.body.classList.contains(SCROLL_LOCK_CLASS)).toBe(true);
    expect(service.locked).toBe(true);
  });

  it('dois modais empilhados so destravam quando o ultimo fecha', () => {
    service.lock();
    service.lock();
    service.unlock();
    expect(document.body.classList.contains(SCROLL_LOCK_CLASS)).toBe(true);
    service.unlock();
    expect(document.body.classList.contains(SCROLL_LOCK_CLASS)).toBe(false);
    expect(service.locked).toBe(false);
  });

  it('unlock a mais nao deixa o contador negativo', () => {
    service.unlock();
    service.unlock();
    service.lock();
    service.unlock();
    expect(document.body.classList.contains(SCROLL_LOCK_CLASS)).toBe(false);
  });

  it('guarda a posicao da pagina e devolve o scroll ao destravar', () => {
    window.scrollTo(0, 0);
    service.lock();
    expect(document.body.style.top).toBe('0px');
    service.unlock();
    expect(document.body.style.top).toBe('');
  });

  it('reset solta qualquer trava pendente', () => {
    service.lock();
    service.lock();
    service.lock();
    service.reset();
    expect(document.body.classList.contains(SCROLL_LOCK_CLASS)).toBe(false);
    expect(service.locked).toBe(false);
  });
});
