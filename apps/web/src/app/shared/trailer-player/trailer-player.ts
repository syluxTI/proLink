import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterRenderEffect, computed, inject, input, signal, untracked, viewChild } from '@angular/core';
import { animate, spring, stagger, utils } from 'animejs';
import type { Platform } from '../../core/api/api.types';
import type { TrailerFilm as TrailerFilmPlan } from '../../core/api/film.types';
import type { MediaFit, TrailerScene, TrailerScript, TrailerTypeface } from '../../core/api/trailer.types';
import { resolveTrailerTypeface } from '../../core/api/trailer.types';
import { MotionService } from '../../core/motion/motion';
import { platformMeta } from '../../core/platforms/platforms';
import type { FilmAudioEngine } from '../film-audio/film-audio.engine';
import { FilmAudioService } from '../film-audio/film-audio.service';
import { GeminiFilter } from '../motion/gemini-filter';
import { PlatformIcon } from '../platform-icon/platform-icon';
import { SoundToggle } from '../sound-toggle/sound-toggle';
import { TrailerFilm } from '../trailer-film/trailer-film';
import { I18nService } from '../../core/i18n/i18n.service';

const WAVE_MIN_GAP_MS = 400;

@Component({
  selector: 'app-trailer-player',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PlatformIcon, GeminiFilter, TrailerFilm, SoundToggle],
  host: {
    '[style.--c1]': 'palette()[0]',
    '[style.--c2]': 'palette()[1]',
    '[style.--c3]': 'palette()[2]',
    '[class]': "'mood-' + script().mood + ' face-' + typeface()",
  },
  template: `
    @if (filmPlan(); as plan) {
      <app-trailer-film [film]="plan" [palette]="palette()" [playing]="playing()" [priority]="filmPriority()" [typeface]="typeface()" />
      @if (showSound()) {
        <app-sound-toggle class="sound" [muted]="soundMuted()" [busy]="soundBusy()" [compact]="compactSound()" (toggled)="toggleSound()" />
      }
    } @else {
    <div class="bg" aria-hidden="true">
      <span class="band b1"></span>
      <span class="band b2"></span>
      <span class="band b3"></span>
    </div>
    <div class="ink" aria-hidden="true">
      <svg viewBox="0 0 120 60" preserveAspectRatio="none" focusable="false">
        <g class="flow f1"><path d="M-30 17 C 2 7, 26 29, 56 19 S 110 5, 150 15" /></g>
        <g class="flow f2"><path d="M-30 33 C 6 25, 32 45, 62 35 S 116 21, 150 31" /></g>
        <g class="flow f3"><path d="M-30 48 C 10 41, 36 58, 68 47 S 120 37, 150 45" /></g>
      </svg>
    </div>
    <div class="glow" aria-hidden="true"></div>
    <div class="scene" [attr.data-kind]="scene().kind">
      @if (scene().media; as media) {
        <div class="media" [class.contain]="mediaFit() === 'contain'" aria-hidden="true">
          <img [src]="media" alt="" loading="eager" decoding="async" referrerpolicy="no-referrer" (error)="hideImage($event)" />
        </div>
      }
      @switch (scene().kind) {
        @case ('title') {
          <h3 class="t-title"><span class="chars">@for (group of charGroups(); track $index) {<span class="w">@for (ch of group; track $index) {<span class="ch">{{ ch }}</span>}</span>}</span></h3>
          @if (scene().sub) {
            <p class="t-sub">{{ scene().sub }}</p>
          }
        }
        @case ('statement') {
          <p class="t-statement">{{ scene().text }}</p>
          @if (scene().sub) {
            <p class="t-sub">{{ scene().sub }}</p>
          }
        }
        @case ('list') {
          <p class="t-label">{{ scene().text }}</p>
          <ul class="t-list">
            @for (item of scene().items ?? []; track $index) {
              <li><i></i>{{ item }}</li>
            }
          </ul>
        }
        @case ('stat') {
          <p class="t-value">{{ scene().value ?? scene().text }}</p>
          <p class="t-sub">{{ scene().value ? scene().text : (scene().sub ?? '') }}</p>
        }
        @case ('quote') {
          <span class="t-mark" aria-hidden="true">“</span>
          <p class="t-quote">{{ scene().text }}</p>
          @if (scene().sub) {
            <p class="t-sub">{{ scene().sub }}</p>
          }
        }
        @case ('cta') {
          <span class="t-cta">
            <app-platform-icon [platform]="platform()" [size]="26" />
            {{ scene().text }}
          </span>
          @if (scene().sub) {
            <p class="t-sub">{{ scene().sub }}</p>
          }
        }
      }
      @if (scene().emoji) {
        <span class="t-emoji" aria-hidden="true">{{ scene().emoji }}</span>
      }
    </div>
    <div class="progress" aria-hidden="true">
      @for (s of script().scenes; track $index) {
        <span [class.done]="$index < index()" [class.active]="$index === index()"><i [style.animation-duration.ms]="s.durationMs"></i></span>
      }
    </div>
    @if (navigable()) {
      <div class="zones">
        <button type="button" class="zone prev" [attr.aria-label]="t('trailer.prevScene')" (click)="prev()"></button>
        <button type="button" class="zone next" [attr.aria-label]="t('trailer.nextScene')" (click)="next()"></button>
      </div>
    }
    }
    @if (waving()) {
      @for (cycle of waveCycles(); track cycle) {
        <app-gemini-filter [duration]="1700" (done)="onWaveDone()" />
      }
    }
  `,
  styleUrl: './trailer-player.scss',
})
export class TrailerPlayer {
  readonly script = input.required<TrailerScript>();
  readonly platform = input.required<Platform>();
  readonly playing = input(true);
  readonly interactive = input(false);
  readonly filtering = input(false);

  private readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;
  private readonly audio = inject(FilmAudioService);

  readonly index = signal(0);
  readonly filmPlan = computed<TrailerFilmPlan | null>(() => {
    const script = this.script();
    if (script.mood === 'hype') return null;
    return script.film ?? null;
  });
  readonly filmPriority = computed(() => (this.interactive() ? 3 : 1));
  readonly soundMuted = computed(() => this.audio.muted());
  readonly soundBusy = signal(false);
  readonly compactSound = computed(() => this.motion.compact());
  readonly showSound = computed(() => !!this.filmPlan() && this.audio.supported && (this.interactive() || this.playing()));
  readonly navigable = computed(() => !this.filmPlan() && this.interactive() && this.script().scenes.length > 1);
  private readonly waveCycle = signal(0);
  readonly waveCycles = computed(() => [this.waveCycle()]);
  readonly waving = computed(() => this.filtering() && !this.motion.reducedMotion());
  readonly typeface = computed<TrailerTypeface>(() => resolveTrailerTypeface(this.script()));
  readonly scene = computed<TrailerScene>(() => this.script().scenes[this.index()] ?? this.script().scenes[0]!);
  readonly mediaFit = computed<MediaFit>(() => this.scene().mediaFit ?? 'cover');
  readonly chars = computed(() => Array.from(this.scene().text));
  readonly charGroups = computed(() => {
    const groups: string[][] = [];
    let blank: boolean | null = null;
    for (const ch of this.chars()) {
      const isBlank = /\s/.test(ch);
      if (blank !== isBlank) {
        groups.push([]);
        blank = isBlank;
      }
      groups[groups.length - 1]!.push(ch);
    }
    return groups;
  });
  readonly palette = computed(() => {
    const p = this.script().palette;
    const meta = platformMeta(this.platform());
    return [p[0] ?? meta.color, p[1] ?? p[0] ?? meta.color, p[2] ?? p[0] ?? meta.color];
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = inject(MotionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly filmView = viewChild(TrailerFilm);
  private engine: FilmAudioEngine | null = null;
  private enginePlan: TrailerFilmPlan | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private visible = true;
  private destroyed = false;
  private waveAt = Number.NEGATIVE_INFINITY;
  private waveStalled = false;

  constructor() {
    const io = new IntersectionObserver(
      ([entry]) => {
        if (this.destroyed) return;
        const visible = entry?.isIntersecting ?? true;
        if (visible === this.visible) return;
        this.visible = visible;
        if (visible) this.enter();
        else this.freeze();
        this.schedule();
        this.syncAudio();
      },
      { rootMargin: '150px' },
    );
    io.observe(this.host.nativeElement);
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      io.disconnect();
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      this.freeze();
      this.engine?.dispose();
      this.engine = null;
      this.enginePlan = null;
    });

    afterRenderEffect(() => {
      this.index();
      this.script();
      untracked(() => this.enter());
    });

    afterRenderEffect(() => {
      this.playing();
      untracked(() => this.schedule());
    });

    afterRenderEffect(() => {
      const plan = this.filmPlan();
      this.palette();
      untracked(() => this.ensureEngine(plan));
    });

    afterRenderEffect(() => {
      this.playing();
      this.filmPlan();
      untracked(() => this.syncAudio());
    });

    afterRenderEffect(() => {
      const active = this.waving();
      untracked(() => {
        if (active) return;
        this.waveAt = Number.NEGATIVE_INFINITY;
        this.waveStalled = false;
      });
    });
  }

  private freeze(): void {
    if (this.filmPlan()) return;
    const root = this.host.nativeElement;
    utils.remove([root, ...Array.from(root.querySelectorAll('*'))]);
  }

  private ensureEngine(plan: TrailerFilmPlan | null): void {
    if (this.destroyed) return;
    if (!plan || !this.audio.supported) {
      if (this.engine) {
        this.engine.dispose();
        this.engine = null;
        this.enginePlan = null;
      }
      return;
    }
    if (this.engine && this.enginePlan === plan) return;
    this.engine?.dispose();
    this.audio.setMuted(true);
    this.engine = this.audio.create(plan.audio, plan.durationMs, this.palette());
    this.enginePlan = plan;
    this.engine.setMuted(true);
    this.syncAudio();
  }

  private syncAudio(): void {
    const engine = this.engine;
    if (!engine) return;
    if (this.destroyed || !this.playing() || !this.visible) {
      engine.stop();
      return;
    }
    engine.seek(this.filmView()?.timeMs() ?? 0);
    void Promise.resolve(engine.start()).catch(() => undefined);
  }

  toggleSound(): void {
    this.audio.toggleMuted();
    const engine = this.engine;
    if (!engine) return;
    const muted = this.audio.muted();
    engine.setMuted(muted);
    if (muted) return;
    this.soundBusy.set(true);
    void Promise.resolve(engine.start())
      .catch(() => undefined)
      .finally(() => this.soundBusy.set(false));
  }

  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.destroyed || this.filmPlan()) return;
    if (!this.playing() || !this.visible || this.motion.reducedMotion()) return;
    const duration = this.scene().durationMs;
    this.timer = setTimeout(() => this.next(), duration);
  }

  next(): void {
    this.step(1);
  }

  prev(): void {
    this.step(-1);
  }

  onWaveDone(): void {
    if (this.destroyed || this.waveStalled || !this.waving()) return;
    const now = performance.now();
    const gap = now - this.waveAt;
    this.waveAt = now;
    if (gap < WAVE_MIN_GAP_MS) {
      this.waveStalled = true;
      return;
    }
    queueMicrotask(() => {
      if (this.destroyed || this.waveStalled || !this.waving()) return;
      this.waveCycle.update((n) => n + 1);
    });
  }

  hideImage(event: Event): void {
    const target = event.target as HTMLElement;
    const wrap = target.closest<HTMLElement>('.media') ?? target;
    wrap.style.display = 'none';
  }

  private step(delta: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.destroyed || this.filmPlan()) return;
    const total = this.script().scenes.length;
    const sceneEl = this.host.nativeElement.querySelector<HTMLElement>('.scene');
    const advance = () => {
      if (this.destroyed) return;
      this.index.update((i) => (i + delta + total) % total);
      this.schedule();
    };
    if (!sceneEl || this.motion.reducedMotion()) {
      advance();
      return;
    }
    animate(sceneEl, { opacity: [1, 0], translateY: [0, delta > 0 ? -10 : 10], scale: [1, 0.97], duration: 260, ease: 'inQuad', onComplete: advance });
  }

  private enter(): void {
    if (this.destroyed || this.filmPlan()) return;
    const root = this.host.nativeElement;
    const sceneEl = root.querySelector<HTMLElement>('.scene');
    if (!sceneEl) return;
    const media = sceneEl.querySelector<HTMLElement>('.media');
    const mediaImg = sceneEl.querySelector<HTMLElement>('.media img');
    if (media) media.style.display = '';
    const bands = root.querySelectorAll<HTMLElement>('.band');
    const ink = root.querySelector<HTMLElement>('.ink');
    const bg = root.querySelector<HTMLElement>('.bg');
    const styles = getComputedStyle(root);
    const bandOp = Number.parseFloat(styles.getPropertyValue('--band-op')) || 0.62;
    const inkOp = Number.parseFloat(styles.getPropertyValue('--ink-op')) || 0.5;
    if (this.motion.reducedMotion()) {
      utils.set(sceneEl, { opacity: 1, translateY: 0, scale: 1 });
      if (media) utils.set(media, { opacity: 1 });
      if (mediaImg) utils.set(mediaImg, { scale: 1, translateX: '0%', translateY: '0%' });
      if (bg) utils.set(bg, { opacity: 1, scale: 1, translateX: '0%' });
      if (ink) utils.set(ink, { opacity: inkOp, translateX: '0%', scale: 1 });
      if (bands.length) utils.set(bands, { opacity: bandOp });
      return;
    }
    utils.set(sceneEl, { opacity: 1, translateY: 0, scale: 1 });
    const kind = this.scene().kind;
    const dir = this.index() % 2 ? -1 : 1;
    const flowMs = this.scene().durationMs + 900;
    if (bg) animate(bg, { scale: [1.03, 1.09], translateX: [`${dir * -1.8}%`, `${dir * 1.8}%`], duration: flowMs, ease: 'inOutSine' });
    if (bands.length) animate(bands, { opacity: [0, bandOp], duration: 900, delay: stagger(130), ease: 'outQuad' });
    if (ink) {
      animate(ink, { opacity: [0, inkOp], duration: 1100, ease: 'outQuad' });
      animate(ink, { translateX: [`${dir * 5}%`, `${dir * -5}%`], scale: [1.02, 1.08], duration: flowMs + 300, ease: 'inOutSine' });
    }
    const glow = root.querySelector('.glow');
    if (glow) animate(glow, { translateX: [`${dir * -26}%`, `${dir * 26}%`], scale: [1, 1.22], duration: this.scene().durationMs + 400, ease: 'inOutSine' });

    if (media) animate(media, { opacity: [0, 1], duration: 760, ease: 'outQuad' });
    if (mediaImg) {
      const contain = this.mediaFit() === 'contain';
      const dir = this.index() % 2 ? -1 : 1;
      const shift = (contain ? 0.9 : 2.2) * dir;
      animate(mediaImg, {
        scale: contain ? [1, 1.05] : [1.06, 1.17],
        translateX: [`${-shift}%`, `${shift}%`],
        translateY: [contain ? '0.6%' : '1.4%', contain ? '-0.6%' : '-1.4%'],
        duration: this.scene().durationMs + 600,
        ease: 'inOutSine',
      });
    }

    if (kind === 'title') {
      const chars = sceneEl.querySelectorAll('.ch');
      animate(chars, { opacity: [0, 1], translateY: ['60%', '0%'], rotate: [8, 0], delay: stagger(28), duration: 700, ease: 'outExpo' });
      const sub = sceneEl.querySelector('.t-sub');
      if (sub) animate(sub, { opacity: [0, 1], translateY: [10, 0], duration: 600, delay: 350, ease: 'outCubic' });
      return;
    }
    if (kind === 'list') {
      const label = sceneEl.querySelector('.t-label');
      if (label) animate(label, { opacity: [0, 1], translateY: [8, 0], duration: 450, ease: 'outCubic' });
      animate(sceneEl.querySelectorAll('li'), { opacity: [0, 1], translateX: [-18, 0], delay: stagger(110, { start: 150 }), duration: 600, ease: 'outCubic' });
      return;
    }
    if (kind === 'stat') {
      const value = sceneEl.querySelector('.t-value');
      if (value) animate(value, { opacity: [0, 1], scale: [0.6, 1], duration: 900, ease: spring({ stiffness: 180, damping: 12 }) });
      const sub = sceneEl.querySelector('.t-sub');
      if (sub) animate(sub, { opacity: [0, 1], translateY: [8, 0], duration: 500, delay: 250, ease: 'outCubic' });
      return;
    }
    if (kind === 'cta') {
      const cta = sceneEl.querySelector('.t-cta');
      if (cta) {
        animate(cta, { opacity: [0, 1], scale: [0.7, 1], duration: 800, ease: spring({ stiffness: 220, damping: 13 }) });
        animate(cta, { scale: [1, 1.04, 1], duration: 1400, delay: 900, loop: true, ease: 'inOutSine' });
      }
      const sub = sceneEl.querySelector('.t-sub');
      if (sub) animate(sub, { opacity: [0, 1], duration: 500, delay: 400 });
      return;
    }
    animate(sceneEl.querySelectorAll(':scope > :not(.media)'), { opacity: [0, 1], translateY: [14, 0], delay: stagger(90), duration: 650, ease: 'outCubic' });
  }
}
