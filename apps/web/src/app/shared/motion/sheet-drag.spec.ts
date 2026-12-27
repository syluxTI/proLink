import { DISMISS_RATIO, SheetDrag } from './sheet-drag';

const HEIGHT = 500;

function fakeSheet(scrollTop = 0): HTMLElement {
  const sheet = document.createElement('div');
  const header = document.createElement('header');
  const button = document.createElement('button');
  header.appendChild(button);
  sheet.appendChild(header);
  document.body.appendChild(sheet);
  sheet.getBoundingClientRect = () => ({ height: HEIGHT, width: 320, top: 0, left: 0, right: 320, bottom: HEIGHT, x: 0, y: 0, toJSON: () => ({}) });
  Object.defineProperty(sheet, 'scrollTop', { value: scrollTop, writable: true });
  Object.defineProperty(sheet, 'scrollHeight', { value: HEIGHT * 3, writable: true });
  Object.defineProperty(sheet, 'clientHeight', { value: HEIGHT, writable: true });
  return sheet;
}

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
  } as unknown as PointerEvent;
}

function makeDrag(sheet: HTMLElement, closed: { count: number }, anywhere = false): SheetDrag {
  return new SheetDrag({
    sheet: () => sheet,
    scrim: () => null,
    close: () => (closed.count += 1),
    reducedMotion: () => false,
    anywhere,
  });
}

describe('SheetDrag pelo header', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('arrastar o header para baixo o bastante fecha o modal', () => {
    const sheet = fakeSheet();
    const header = sheet.querySelector('header')!;
    const closed = { count: 0 };
    const drag = makeDrag(sheet, closed, true);

    drag.handleDown(pointer(header, 100));
    drag.move(pointer(header, 100 + HEIGHT * DISMISS_RATIO + 20));
    drag.up(pointer(header, 100 + HEIGHT * DISMISS_RATIO + 20));

    expect(closed.count).toBe(1);
  });

  it('um puxao curto para baixo ja fecha, como um arremesso', () => {
    const sheet = fakeSheet();
    const header = sheet.querySelector('header')!;
    const closed = { count: 0 };
    const drag = makeDrag(sheet, closed, true);

    drag.handleDown(pointer(header, 100));
    drag.move(pointer(header, 118));
    drag.up(pointer(header, 118));

    expect(closed.count).toBe(1);
  });

  it('tremor de alguns pixels nao fecha', () => {
    const sheet = fakeSheet();
    const header = sheet.querySelector('header')!;
    const closed = { count: 0 };
    const drag = makeDrag(sheet, closed, true);

    drag.handleDown(pointer(header, 100));
    drag.move(pointer(header, 103));
    drag.up(pointer(header, 103));

    expect(closed.count).toBe(0);
  });

  it('empurrar o header para cima nao fecha', () => {
    const sheet = fakeSheet();
    const header = sheet.querySelector('header')!;
    const closed = { count: 0 };
    const drag = makeDrag(sheet, closed, true);

    drag.handleDown(pointer(header, 300));
    drag.move(pointer(header, 180));
    drag.up(pointer(header, 180));

    expect(closed.count).toBe(0);
  });

  it('o header arrasta mesmo com o formulario ja rolado', () => {
    const sheet = fakeSheet(240);
    const header = sheet.querySelector('header')!;
    const closed = { count: 0 };
    const drag = makeDrag(sheet, closed, true);

    drag.handleDown(pointer(header, 100));
    drag.move(pointer(header, 100 + HEIGHT * DISMISS_RATIO + 20));
    drag.up(pointer(header, 100 + HEIGHT * DISMISS_RATIO + 20));

    expect(closed.count).toBe(1);
  });

  it('pressionar um botao dentro do header nao vira arrasto', () => {
    const sheet = fakeSheet();
    const button = sheet.querySelector('button')!;
    const closed = { count: 0 };
    const drag = makeDrag(sheet, closed, true);

    drag.handleDown(pointer(button, 100));
    drag.move(pointer(button, 400));
    drag.up(pointer(button, 400));

    expect(closed.count).toBe(0);
    expect(drag.dragging).toBe(false);
  });

  it('o gesto pelo header marca o arrasto, entao o clique seguinte nao dispara acao', () => {
    const sheet = fakeSheet();
    const header = sheet.querySelector('header')!;
    const closed = { count: 0 };
    const drag = makeDrag(sheet, closed, true);

    drag.handleDown(pointer(header, 100));
    drag.move(pointer(header, 100 + HEIGHT * DISMISS_RATIO + 20));
    drag.up(pointer(header, 100 + HEIGHT * DISMISS_RATIO + 20));

    expect(drag.swallowedClick()).toBe(true);
  });
});
