import { DOCUMENT } from '@angular/common';
import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  type ComponentRef,
  DestroyRef,
  ElementRef,
  ViewContainerRef,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { engine, utils } from 'animejs';
import type { Platform } from '../../core/api/api.types';
import type { TrailerScene, TrailerScript } from '../../core/api/trailer.types';
import { TrailerPlayer } from '../../shared/trailer-player/trailer-player';

export type RenderFormat = '9:16' | '1:1' | '16:9';

export interface RenderBox {
  w: number;
  h: number;
}

export interface TrailerPlan {
  scenes: { index: number; durationMs: number }[];
  totalMs: number;
}

interface RenderClock {
  nowMs: number;
}

interface RenderBridge {
  promise: Promise<void>;
  resolve: () => void;
  reject: (reason: unknown) => void;
}

declare global {
  interface Window {
    __TRAILER__?: TrailerScript;
    __RENDER_FORMAT__?: RenderFormat;
    __RENDER_PLATFORM__?: Platform;
    __RENDER_CLOCK__?: RenderClock;
    __RENDER_BRIDGE__?: RenderBridge;
    __renderReady?: Promise<void>;
    __setFrame?: (sceneIndex: number, sceneTimeMs: number) => Promise<void>;
    __trailerPlan?: () => TrailerPlan;
    __RENDER_ENGINE_OWNER__?: 'route';
  }
}

const BOXES: Record<RenderFormat, RenderBox> = {
  '9:16': { w: 270, h: 480 },
  '1:1': { w: 270, h: 270 },
  '16:9': { w: 480, h: 270 },
};

const FORMATS = Object.keys(BOXES) as RenderFormat[];

const MOUNT_STRIDE_MS = 10_000_000;
const RESUME_LEAD_MS = 12;
const FORCED_TICK_GAP_MS = 1000;
const ENGINE_FPS = 1000;
const FONT_FAMILY = 'Inter Render';
const FONT_WEIGHTS = [400, 500, 600, 650, 700, 800, 900];
const IMAGE_SETTLE_TIMEOUT_MS = 8000;
const FONT_PROBE = 'AaGgQq0123456789 ÁáÃãÇçÉéÍíÓóÕõÚú ĄąŁłŘř Ầầ Бб Αα';

const DEMO_SCRIPT: TrailerScript = {
  mood: 'hype',
  palette: ['#0066FF', '#5E5CE6', '#FF2D55'],
  headline: 'Todas as suas redes',
  tagline: 'Em uma tela só',
  hashtags: ['#loopgate'],
  scenes: [
    { kind: 'title', text: 'Todas as suas redes', sub: 'Em uma tela só', items: null, value: null, emoji: '🔗', durationMs: 2600 },
    { kind: 'statement', text: 'Um link, tudo no lugar certo', sub: 'Sem gambiarra', items: null, value: null, emoji: null, durationMs: 2200 },
    { kind: 'list', text: 'O que você ganha', sub: null, items: ['Página pronta em minutos', 'Métricas de verdade', 'Trailer automático'], value: null, emoji: null, durationMs: 3000 },
    { kind: 'stat', text: 'cliques rastreados', sub: null, items: null, value: '128k', emoji: '📈', durationMs: 2400 },
    { kind: 'quote', text: 'Trocamos cinco ferramentas por uma', sub: 'Ana, criadora', items: null, value: null, emoji: null, durationMs: 2600 },
    { kind: 'cta', text: 'loopgate.app', sub: 'comece grátis', items: null, value: null, emoji: null, durationMs: 2400 },
  ],
};

@Component({
  selector: 'app-render-trailer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[style.width.px]': 'box().w',
    '[style.height.px]': 'box().h',
  },
  template: `
    <div class="stage" [style.width.px]="box().w" [style.height.px]="box().h">
      <ng-container #stage />
    </div>
    @if (failure(); as message) {
      <div class="fail">{{ message }}</div>
    }
  `,
  styleUrl: './render-trailer.scss',
})
export class RenderTrailer {
  private readonly stage = viewChild.required('stage', { read: ViewContainerRef });

  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly appRef = inject(ApplicationRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly format = signal<RenderFormat>('9:16');
  readonly failure = signal<string | null>(null);
  readonly box = computed<RenderBox>(() => BOXES[this.format()]);

  private script: TrailerScript | null = null;
  private platform: Platform = 'CUSTOM';
  private clock: RenderClock | null = null;
  private player: ComponentRef<TrailerPlayer> | null = null;
  private mountedIndex = -1;
  private mountBase = 0;
  private appliedLocal = 0;
  private queue: Promise<void> = Promise.resolve();

  constructor() {
    this.markNoindex();
    this.document.body.classList.add('render-mode');
    this.destroyRef.onDestroy(() => {
      this.unmount();
      this.document.body.classList.remove('render-mode');
      const view = this.document.defaultView;
      if (!view) return;
      delete view.__setFrame;
      delete view.__trailerPlan;
      delete view.__RENDER_ENGINE_OWNER__;
    });
    afterNextRender(() => void this.boot());
  }

  private async boot(): Promise<void> {
    const bridge = this.bridge();
    try {
      this.script = this.readScript();
      this.platform = this.readPlatform();
      this.format.set(this.readFormat());
      this.clock = this.readClock();
      this.mountBase = this.clock.nowMs;

      engine.useDefaultMainLoop = false;
      engine.pauseOnDocumentHidden = false;
      engine.fps = ENGINE_FPS;

      const view = this.document.defaultView;
      if (view) {
        view.__setFrame = (sceneIndex: number, sceneTimeMs: number) => this.enqueue(sceneIndex, sceneTimeMs);
        view.__trailerPlan = () => this.plan();
        view.__RENDER_ENGINE_OWNER__ = 'route';
      }

      await this.loadFonts();
      await this.enqueue(0, 0);
      bridge.resolve();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.failure.set(message);
      bridge.reject(error);
    }
  }

  private bridge(): RenderBridge {
    const view = this.document.defaultView;
    const existing = view?.__RENDER_BRIDGE__;
    if (existing) return existing;
    let resolve: () => void = () => undefined;
    let reject: (reason: unknown) => void = () => undefined;
    const promise = new Promise<void>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const bridge: RenderBridge = { promise, resolve, reject };
    if (view) {
      view.__RENDER_BRIDGE__ = bridge;
      view.__renderReady = promise;
    }
    return bridge;
  }

  private query(name: string): string | null {
    const view = this.document.defaultView;
    if (!view) return null;
    return new URLSearchParams(view.location.search).get(name);
  }

  private readScript(): TrailerScript {
    const raw = this.document.defaultView?.__TRAILER__ ?? (this.query('demo') !== null ? DEMO_SCRIPT : undefined);
    if (!raw || typeof raw !== 'object') throw new Error('[render] window.__TRAILER__ ausente');
    const scenes = (raw as TrailerScript).scenes;
    if (!Array.isArray(scenes) || scenes.length === 0) throw new Error('[render] window.__TRAILER__.scenes vazio');
    for (const [position, scene] of scenes.entries()) {
      if (!scene || typeof scene !== 'object') throw new Error(`[render] cena ${position} invalida`);
      if (!Number.isFinite(scene.durationMs) || scene.durationMs <= 0) throw new Error(`[render] cena ${position} sem durationMs`);
    }
    return raw;
  }

  private readFormat(): RenderFormat {
    const raw = (this.query('format') as RenderFormat | null) ?? this.document.defaultView?.__RENDER_FORMAT__;
    if (raw === null || raw === undefined) return '9:16';
    if (!FORMATS.includes(raw)) throw new Error(`[render] window.__RENDER_FORMAT__ invalido: ${String(raw)}`);
    return raw;
  }

  private readPlatform(): Platform {
    return this.document.defaultView?.__RENDER_PLATFORM__ ?? 'CUSTOM';
  }

  private readClock(): RenderClock {
    const clock = this.document.defaultView?.__RENDER_CLOCK__;
    if (!clock || typeof clock.nowMs !== 'number') {
      throw new Error('[render] window.__RENDER_CLOCK__ ausente: abra /_render/trailer com um carregamento completo de pagina');
    }
    const previous = clock.nowMs;
    const probe = previous + 1;
    clock.nowMs = probe;
    const wired = Date.now() === probe;
    clock.nowMs = previous;
    if (!wired) throw new Error('[render] Date.now nao esta ligado a window.__RENDER_CLOCK__: recarregue a rota do zero');
    return clock;
  }

  private async loadFonts(): Promise<void> {
    const fonts = this.document.fonts;
    if (!fonts) throw new Error('[render] document.fonts indisponivel');
    try {
      await Promise.all(FONT_WEIGHTS.map((weight) => fonts.load(`${weight} 16px "${FONT_FAMILY}"`, FONT_PROBE)));
    } catch (error) {
      throw new Error(`[render] falha ao carregar ${FONT_FAMILY}: ${error instanceof Error ? error.message : String(error)}`);
    }
    await fonts.ready;
    const missing = FONT_WEIGHTS.filter((weight) => !fonts.check(`${weight} 16px "${FONT_FAMILY}"`, FONT_PROBE));
    if (missing.length) throw new Error(`[render] ${FONT_FAMILY} nao resolveu nos pesos ${missing.join(', ')}`);
  }

  private plan(): TrailerPlan {
    const scenes = this.requireScript().scenes;
    return {
      scenes: scenes.map((scene, index) => ({ index, durationMs: scene.durationMs })),
      totalMs: scenes.reduce((total, scene) => total + scene.durationMs, 0),
    };
  }

  private enqueue(sceneIndex: number, sceneTimeMs: number): Promise<void> {
    const next = this.queue.then(
      () => this.applyFrame(sceneIndex, sceneTimeMs),
      () => this.applyFrame(sceneIndex, sceneTimeMs),
    );
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async applyFrame(sceneIndex: number, sceneTimeMs: number): Promise<void> {
    const scenes = this.requireScript().scenes;
    const clock = this.clock;
    if (!clock) throw new Error('[render] relogio virtual indisponivel');

    const index = clampInt(sceneIndex, 0, scenes.length - 1);
    const scene = scenes[index] as TrailerScene;
    const local = clampNumber(sceneTimeMs, 0, scene.durationMs);
    const reusable = this.player !== null && this.mountedIndex === index && local > this.appliedLocal;

    if (!reusable) {
      this.mountBase += MOUNT_STRIDE_MS;
      clock.nowMs = this.mountBase;
      this.mount(index);
      this.mountedIndex = index;
      this.appRef.tick();
      await this.settleImages();
    }

    this.appliedLocal = local;
    clock.nowMs = this.mountBase + local - RESUME_LEAD_MS;
    const internals = engine as unknown as { _lastTickTime?: number };
    if (typeof internals._lastTickTime === 'number') internals._lastTickTime = clock.nowMs - FORCED_TICK_GAP_MS;
    engine.update();
    void this.host.nativeElement.offsetHeight;
    this.positionCssAnimations(index, local);
    await this.nextPaint();
  }

  private mount(index: number): void {
    this.unmount();
    const script = this.requireScript();
    const ref = this.stage().createComponent(TrailerPlayer);
    ref.setInput('script', script);
    ref.setInput('platform', this.platform);
    ref.setInput('playing', false);
    ref.instance.index.set(index);
    this.player = ref;
  }

  private async settleImages(): Promise<void> {
    const ref = this.player;
    if (!ref) return;
    const root = ref.location.nativeElement as HTMLElement;
    const images = Array.from(root.querySelectorAll('img'));
    if (!images.length) return;
    await Promise.all(images.map((image) => settleImage(image)));
  }

  private unmount(): void {
    const ref = this.player;
    this.player = null;
    this.mountedIndex = -1;
    if (!ref) return;
    const root = ref.location.nativeElement as HTMLElement;
    utils.remove([root, ...Array.from(root.querySelectorAll('*'))]);
    ref.destroy();
  }

  private positionCssAnimations(index: number, local: number): void {
    const scenes = this.requireScript().scenes;
    let elapsed = 0;
    for (let i = 0; i < index; i += 1) elapsed += scenes[i]!.durationMs;
    const globalMs = elapsed + local;
    for (const animation of this.document.getAnimations()) {
      animation.pause();
      const target = (animation.effect as KeyframeEffect | null)?.target ?? null;
      const scoped = target instanceof Element && target.closest('.progress') !== null;
      animation.currentTime = scoped ? local : globalMs;
    }
  }

  private nextPaint(): Promise<void> {
    const view = this.document.defaultView;
    if (!view) return Promise.resolve();
    return new Promise<void>((resolve) => {
      view.requestAnimationFrame(() => view.requestAnimationFrame(() => resolve()));
    });
  }

  private requireScript(): TrailerScript {
    const script = this.script;
    if (!script) throw new Error('[render] roteiro nao carregado');
    return script;
  }

  private markNoindex(): void {
    const existing = this.document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const tag = existing ?? this.document.createElement('meta');
    tag.setAttribute('name', 'robots');
    tag.setAttribute('content', 'noindex, nofollow, noarchive');
    if (!existing) this.document.head.appendChild(tag);
  }
}

function settleImage(image: HTMLImageElement): Promise<void> {
  if (!image.getAttribute('src')) return Promise.resolve();
  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = (): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      image.removeEventListener('load', finish);
      image.removeEventListener('error', finish);
      resolve();
    };
    const timer = setTimeout(finish, IMAGE_SETTLE_TIMEOUT_MS);
    image.addEventListener('load', finish);
    image.addEventListener('error', finish);
    if (typeof image.decode !== 'function') return;
    void image
      .decode()
      .then(finish)
      .catch(() => finish());
  });
}

function clampInt(value: number, min: number, max: number): number {
  const integer = Number.isFinite(value) ? Math.trunc(value) : 0;
  return Math.min(Math.max(integer, min), max);
}

function clampNumber(value: number, min: number, max: number): number {
  const numeric = Number.isFinite(value) ? value : 0;
  return Math.min(Math.max(numeric, min), max);
}
