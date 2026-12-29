import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterRenderEffect, computed, inject, input, signal, untracked, viewChild } from '@angular/core';
import { animate, utils } from 'animejs';
import {
  ACESFilmicToneMapping,
  AmbientLight,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshPhysicalMaterial,
  OctahedronGeometry,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  TetrahedronGeometry,
  TorusGeometry,
  Vector2,
  WebGLRenderer,
  type Material,
} from 'three';
import type { FilmObject, TrailerFilm as TrailerFilmPlan } from '../../core/api/film.types';
import { MotionService } from '../../core/motion/motion';
import { activeBeats, cameraAt, filmProgress, objectAt, seededNoise, type FilmBeatPhase } from './film-stage';
import { releaseWebglSlot, requestWebglSlot, webglSupported, type WebglSlot } from './webgl-budget';

type StageMode = 'webgl' | 'static' | 'still';

const SIMPLEX = `
vec3 filmMod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 filmMod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 filmPermute(vec4 x) { return filmMod289(((x * 34.0) + 1.0) * x); }
vec4 filmInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = filmMod289(i);
  vec4 p = filmPermute(filmPermute(filmPermute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = filmInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}`;

const DISPLACE = `#include <begin_vertex>
  vec3 filmPos = transformed;
  if (uTwist > 0.001) {
    float filmAng = filmPos.y * uTwist;
    float filmCos = cos(filmAng);
    float filmSin = sin(filmAng);
    filmPos = vec3(filmPos.x * filmCos - filmPos.z * filmSin, filmPos.y, filmPos.x * filmSin + filmPos.z * filmCos);
  }
  float filmA = snoise(filmPos * uFreq + vec3(0.0, uTime * 0.21, uTime * 0.13));
  float filmB = snoise(filmPos * uFreq * 2.3 - vec3(uTime * 0.17, 0.0, uTime * 0.09));
  float filmC = snoise(filmPos * uFreq * 4.1 + vec3(uTime * 0.11));
  float filmDisp = filmA * uAmp + filmB * uAmp * 0.38 + filmC * uAmp * 0.14;
  transformed = filmPos + normalize(normal) * filmDisp;`;

const BG_VERTEX = `
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const BG_FRAGMENT = `
precision highp float;
uniform float uTime;
uniform vec2 uRes;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
float filmHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float filmNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(filmHash(i), filmHash(i + vec2(1.0, 0.0)), f.x), mix(filmHash(i + vec2(0.0, 1.0)), filmHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float filmFbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 4; i++) {
    v += a * filmNoise(p);
    p = p * 2.07 + vec2(2.3, 7.1);
    a *= 0.5;
  }
  return v;
}
void main() {
  vec2 uv = gl_FragCoord.xy / max(uRes, vec2(1.0));
  vec2 p = vec2(uv.x * (uRes.x / max(uRes.y, 1.0)), uv.y);
  float t = uTime * 0.045;
  float n1 = filmFbm(p * 1.35 + vec2(t, -t * 0.6));
  float n2 = filmFbm(p * 2.4 - vec2(t * 0.5, t) + n1 * 0.8);
  vec3 col = mix(uC1 * 0.3, uC1, smoothstep(0.1, 1.0, uv.y * 0.7 + 0.2));
  col = mix(col, uC2, smoothstep(0.34, 0.92, n1) * 0.78);
  col = mix(col, uC3, smoothstep(0.44, 0.98, n2) * 0.54);
  col *= 0.4 + 0.6 * smoothstep(1.32, 0.2, length(uv - vec2(0.5, 0.52)) * 1.18);
  float grain = (filmHash(gl_FragCoord.xy * 0.37 + uTime) - 0.5) * 0.026;
  gl_FragColor = vec4(col + grain, 1.0);
}`;

const BEAT_IN_MS = 760;
const BEAT_OUT_MS = 520;
const SAT_COUNT = 5;

@Component({
  selector: 'app-trailer-film',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flat" aria-hidden="true">
      <span class="halo"></span>
      <span class="fband f1"></span>
      <span class="fband f2"></span>
      <span class="fband f3"></span>
    </div>
    @if (mode() === 'webgl') {
      <canvas #canvas class="stage" aria-hidden="true"></canvas>
    }
    <div class="type">
      @for (beat of beats(); track $index) {
        <div class="beat" [class.accent]="beat.accent" [attr.data-kind]="beat.kind">
          <span class="mask"><span class="line">{{ beat.text }}</span></span>
          @if (beat.sub) {
            <span class="mask"><span class="sub">{{ beat.sub }}</span></span>
          }
        </div>
      }
    </div>
    <div class="veil" aria-hidden="true"></div>
  `,
  styleUrl: './trailer-film.scss',
})
export class TrailerFilm {
  readonly film = input.required<TrailerFilmPlan>();
  readonly palette = input.required<readonly string[]>();
  readonly playing = input(true);
  readonly priority = input(0);
  readonly typeface = input<string>('grotesk');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly motion = inject(MotionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  readonly timeMs = signal(0);
  readonly mode = signal<StageMode>('static');
  readonly beats = computed(() => (this.motion.reducedMotion() ? this.film().beats.slice(0, 1) : this.film().beats));
  readonly duration = computed(() => Math.max(1200, this.film().durationMs));

  private slot: WebglSlot | null = null;
  private renderer: WebGLRenderer | null = null;
  private scene: Scene | null = null;
  private camera: PerspectiveCamera | null = null;
  private core: Mesh | null = null;
  private satellites: Group | null = null;
  private backdrop: Mesh | null = null;
  private backdropMaterial: ShaderMaterial | null = null;
  private keyLight: DirectionalLight | null = null;
  private rimLight: DirectionalLight | null = null;
  private spark: PointLight | null = null;
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];
  private readonly uTime = { value: 0 };
  private readonly uAmp = { value: 0.18 };
  private readonly uFreq = { value: 1.4 };
  private readonly uTwist = { value: 0 };
  private readonly res = new Vector2(1, 1);
  private resizeObserver: ResizeObserver | null = null;
  private frame = 0;
  private running = false;
  private visible = false;
  private destroyed = false;
  private startAt = 0;
  private phases: (FilmBeatPhase | null)[] = [];
  private cards: HTMLElement[] = [];

  constructor() {
    const io = new IntersectionObserver(
      ([entry]) => {
        if (this.destroyed) return;
        const visible = entry?.isIntersecting ?? true;
        if (visible === this.visible) return;
        this.visible = visible;
        this.sync();
      },
      { rootMargin: '150px' },
    );
    io.observe(this.host.nativeElement);

    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      io.disconnect();
      this.teardown();
      releaseWebglSlot(this.slot);
      this.slot = null;
    });

    afterRenderEffect(() => {
      this.beats();
      untracked(() => {
        this.cards = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('.beat'));
        this.phases = this.cards.map(() => null);
        for (const card of this.cards) this.rest(card);
        if (this.motion.reducedMotion()) this.still();
        else this.paint(filmProgress(this.timeMs(), this.duration()), this.timeMs());
      });
    });

    afterRenderEffect(() => {
      const canvas = this.canvasRef()?.nativeElement;
      const wanted = this.mode();
      untracked(() => {
        if (wanted !== 'webgl' || !canvas) {
          if (this.renderer) this.teardown();
          return;
        }
        if (!this.renderer) this.build(canvas);
      });
    });

    afterRenderEffect(() => {
      this.playing();
      this.film();
      this.motion.reducedMotion();
      untracked(() => this.sync());
    });

    afterRenderEffect(() => {
      const colors = this.palette();
      untracked(() => this.applyPalette(colors));
    });
  }

  private now(): number {
    return typeof performance === 'undefined' ? Date.now() : performance.now();
  }

  private sync(): void {
    if (this.destroyed) return;
    if (this.motion.reducedMotion()) {
      this.teardown();
      releaseWebglSlot(this.slot);
      this.slot = null;
      this.mode.set('still');
      this.still();
      return;
    }
    if (!this.playing() || !this.visible) {
      this.stop();
      return;
    }
    this.claim();
    this.start();
  }

  private claim(): void {
    if (this.slot || this.mode() === 'static') return;
    if (!webglSupported()) {
      this.mode.set('static');
      return;
    }
    const slot = requestWebglSlot(this.priority());
    if (!slot) {
      this.mode.set('static');
      return;
    }
    slot.onRevoke = () => {
      this.slot = null;
      this.teardown();
      this.mode.set('static');
      if (!this.destroyed) this.start();
    };
    this.slot = slot;
    this.mode.set('webgl');
  }

  private still(): void {
    this.stop();
    const first = this.cards[0];
    if (!first) return;
    utils.set(first, { opacity: 1 });
    const line = first.querySelector<HTMLElement>('.line');
    const sub = first.querySelector<HTMLElement>('.sub');
    if (line) utils.set(line, { opacity: 1, translateY: '0%', filter: 'blur(0px)' });
    if (sub) utils.set(sub, { opacity: 1, translateY: '0%', filter: 'blur(0px)' });
    this.phases = this.cards.map((_, index) => (index === 0 ? 'hold' : null));
  }

  private start(): void {
    if (this.destroyed || this.running || this.motion.reducedMotion()) return;
    if (!this.playing() || !this.visible) return;
    this.running = true;
    this.startAt = this.now() - this.timeMs();
    const tick = () => {
      if (!this.running || this.destroyed) {
        this.running = false;
        return;
      }
      this.frame = requestAnimationFrame(tick);
      if (this.document.hidden) {
        this.startAt = this.now() - this.timeMs();
        return;
      }
      const elapsed = this.now() - this.startAt;
      this.timeMs.set(elapsed);
      this.paint(filmProgress(elapsed, this.duration()), elapsed);
    };
    this.frame = requestAnimationFrame(tick);
  }

  private stop(): void {
    this.running = false;
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private paint(progress: number, elapsed: number): void {
    this.drive(elapsed);
    this.render(progress, elapsed);
  }

  private drive(elapsed: number): void {
    if (!this.cards.length) return;
    const slots = activeBeats(this.beats(), elapsed, this.duration());
    const seen = new Set<number>();
    for (const slot of slots) {
      seen.add(slot.index);
      const card = this.cards[slot.index];
      if (!card) continue;
      const previous = this.phases[slot.index] ?? null;
      if (previous === slot.phase) continue;
      this.phases[slot.index] = slot.phase;
      if (slot.phase === 'out') this.leave(card);
      else if (previous === null) this.enter(card);
    }
    this.cards.forEach((card, index) => {
      if (seen.has(index) || this.phases[index] === null) return;
      this.phases[index] = null;
      this.rest(card);
    });
  }

  private enter(card: HTMLElement): void {
    const line = card.querySelector<HTMLElement>('.line');
    const sub = card.querySelector<HTMLElement>('.sub');
    utils.set(card, { opacity: 1 });
    if (line) {
      animate(line, {
        opacity: [0, 1],
        translateY: ['118%', '0%'],
        filter: ['blur(16px)', 'blur(0px)'],
        duration: BEAT_IN_MS,
        ease: 'outExpo',
      });
    }
    if (sub) {
      animate(sub, {
        opacity: [0, 1],
        translateY: ['92%', '0%'],
        filter: ['blur(12px)', 'blur(0px)'],
        duration: BEAT_IN_MS,
        delay: 150,
        ease: 'outExpo',
      });
    }
  }

  private leave(card: HTMLElement): void {
    const parts = [card.querySelector<HTMLElement>('.line'), card.querySelector<HTMLElement>('.sub')].filter((node): node is HTMLElement => !!node);
    if (!parts.length) {
      utils.set(card, { opacity: 0 });
      return;
    }
    animate(parts, {
      opacity: [1, 0],
      translateY: ['0%', '-72%'],
      filter: ['blur(0px)', 'blur(14px)'],
      duration: BEAT_OUT_MS,
      ease: 'inQuad',
    });
  }

  private rest(card: HTMLElement): void {
    const line = card.querySelector<HTMLElement>('.line');
    const sub = card.querySelector<HTMLElement>('.sub');
    utils.remove(card);
    if (line) {
      utils.remove(line);
      utils.set(line, { opacity: 0, translateY: '118%', filter: 'blur(16px)' });
    }
    if (sub) {
      utils.remove(sub);
      utils.set(sub, { opacity: 0, translateY: '92%', filter: 'blur(12px)' });
    }
    utils.set(card, { opacity: 0 });
  }

  private shape(object: FilmObject): { core: BufferGeometry; sat: BufferGeometry; amp: number; freq: number; flat: boolean } {
    switch (object) {
      case 'ribbon':
        return { core: new TorusGeometry(1.08, 0.12, 40, 220), sat: new TorusGeometry(0.3, 0.04, 18, 80), amp: 0.13, freq: 1.9, flat: false };
      case 'shards':
        return { core: new OctahedronGeometry(1.16, 1), sat: new TetrahedronGeometry(0.34, 0), amp: 0.22, freq: 1.1, flat: true };
      case 'droplets':
        return { core: new SphereGeometry(0.92, 64, 64), sat: new SphereGeometry(0.3, 36, 36), amp: 0.12, freq: 2.2, flat: false };
      case 'orb':
        return { core: new SphereGeometry(1.14, 88, 88), sat: new SphereGeometry(0.24, 40, 40), amp: 0.035, freq: 1.2, flat: false };
      case 'cloth':
        return { core: new PlaneGeometry(2.9, 1.9, 140, 100), sat: new PlaneGeometry(0.7, 0.46, 36, 24), amp: 0.3, freq: 1.05, flat: false };
      default:
        return { core: new IcosahedronGeometry(1.1, 14), sat: new IcosahedronGeometry(0.3, 5), amp: 0.26, freq: 1.45, flat: false };
    }
  }

  private physical(object: FilmObject, color: Color, flat: boolean): MeshPhysicalMaterial {
    const material = new MeshPhysicalMaterial({
      color,
      metalness: object === 'shards' ? 0.42 : 0.08,
      roughness: object === 'orb' ? 0.04 : 0.14,
      transmission: object === 'orb' ? 0.92 : object === 'shards' ? 0.35 : 0.6,
      thickness: object === 'cloth' ? 0.4 : 1.25,
      ior: 1.45,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      iridescence: object === 'shards' ? 0.9 : 0.55,
      iridescenceIOR: 1.6,
      sheen: object === 'cloth' ? 0.9 : 0.25,
      attenuationDistance: 2.4,
      attenuationColor: color.clone(),
      flatShading: flat,
      side: object === 'cloth' ? DoubleSide : undefined,
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms['uTime'] = this.uTime;
      shader.uniforms['uAmp'] = this.uAmp;
      shader.uniforms['uFreq'] = this.uFreq;
      shader.uniforms['uTwist'] = this.uTwist;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uTime;\nuniform float uAmp;\nuniform float uFreq;\nuniform float uTwist;\n${SIMPLEX}`)
        .replace('#include <begin_vertex>', DISPLACE);
    };
    this.materials.push(material);
    return material;
  }

  private tones(): [Color, Color, Color] {
    const colors = this.palette();
    const pick = (index: number, fallback: string) => {
      try {
        return new Color(colors[index] ?? colors[0] ?? fallback);
      } catch {
        return new Color(fallback);
      }
    };
    return [pick(0, '#0066ff'), pick(1, '#5e5ce6'), pick(2, '#ff2d55')];
  }

  private build(canvas: HTMLCanvasElement): void {
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' });
    } catch {
      this.mode.set('static');
      return;
    }
    this.renderer = renderer;
    renderer.setPixelRatio(Math.min(this.document.defaultView?.devicePixelRatio ?? 1, 1.6));
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    const [c1, c2, c3] = this.tones();
    const object = this.film().motion.object;
    const scene = new Scene();
    const camera = new PerspectiveCamera(44, 1, 0.1, 140);
    camera.position.set(0, 0, 5);
    this.scene = scene;
    this.camera = camera;

    const shape = this.shape(object);
    this.geometries.push(shape.core, shape.sat);
    this.uAmp.value = shape.amp;
    this.uFreq.value = shape.freq;
    this.uTwist.value = object === 'ribbon' ? 1.6 : 0;

    const core = new Mesh(shape.core, this.physical(object, c1.clone().lerp(c2, 0.35), shape.flat));
    scene.add(core);
    this.core = core;

    const satMaterial = this.physical(object, c3.clone().lerp(c2, 0.4), shape.flat);
    const satellites = new Group();
    for (let i = 0; i < SAT_COUNT; i++) {
      const sat = new Mesh(shape.sat, satMaterial);
      sat.scale.setScalar(0.55 + (i % 3) * 0.32);
      satellites.add(sat);
    }
    scene.add(satellites);
    this.satellites = satellites;

    const backdropGeometry = new PlaneGeometry(120, 80);
    const backdropMaterial = new ShaderMaterial({
      vertexShader: BG_VERTEX,
      fragmentShader: BG_FRAGMENT,
      depthWrite: false,
      uniforms: {
        uTime: this.uTime,
        uRes: { value: this.res },
        uC1: { value: c1.clone() },
        uC2: { value: c2.clone() },
        uC3: { value: c3.clone() },
      },
    });
    const backdrop = new Mesh(backdropGeometry, backdropMaterial);
    backdrop.position.set(0, 0, -14);
    backdrop.renderOrder = -1;
    scene.add(backdrop);
    this.backdrop = backdrop;
    this.backdropMaterial = backdropMaterial;
    this.geometries.push(backdropGeometry);
    this.materials.push(backdropMaterial);

    const white = new Color('#ffffff');
    const key = new DirectionalLight(c2.clone().lerp(white, 0.55), 3.4);
    key.position.set(2.6, 2.9, 3.4);
    const rim = new DirectionalLight(c3.clone(), 2.3);
    rim.position.set(-3.1, -1.4, -2.2);
    const fill = new DirectionalLight(c1.clone().lerp(white, 0.3), 1.2);
    fill.position.set(-1.4, 2.4, -3.2);
    const spark = new PointLight(c3.clone().lerp(white, 0.25), 9, 14, 2);
    spark.position.set(1.4, -1.1, 2.2);
    scene.add(key, rim, fill, spark, new AmbientLight(c1.clone(), 0.55));
    this.keyLight = key;
    this.rimLight = rim;
    this.spark = spark;

    const resize = () => {
      const element = this.host.nativeElement;
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (!width || !height || !this.renderer || !this.camera) return;
      this.renderer.setSize(width, height, false);
      const ratio = this.renderer.getPixelRatio();
      this.res.set(width * ratio, height * ratio);
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      if (!this.running) this.render(filmProgress(this.timeMs(), this.duration()), this.timeMs());
    };
    const observer = new ResizeObserver(resize);
    observer.observe(this.host.nativeElement);
    this.resizeObserver = observer;
    resize();
  }

  private applyPalette(colors: readonly string[]): void {
    if (!this.backdropMaterial || !colors.length) return;
    const [c1, c2, c3] = this.tones();
    (this.backdropMaterial.uniforms['uC1']!.value as Color).copy(c1);
    (this.backdropMaterial.uniforms['uC2']!.value as Color).copy(c2);
    (this.backdropMaterial.uniforms['uC3']!.value as Color).copy(c3);
  }

  private render(progress: number, elapsed: number): void {
    const renderer = this.renderer;
    const scene = this.scene;
    const camera = this.camera;
    if (!renderer || !scene || !camera) return;
    const motion = this.film().motion;
    this.uTime.value = elapsed / 1000;

    const shot = cameraAt(motion.camera, progress, motion.intensity);
    camera.position.set(shot.x, shot.y, shot.z);
    camera.lookAt(0, shot.lookY, 0);
    camera.rotation.z += (shot.roll * Math.PI) / 180;
    if (Math.abs(camera.fov - shot.fov) > 0.01) {
      camera.fov = shot.fov;
      camera.updateProjectionMatrix();
    }

    const object = motion.object;
    const state = objectAt(object, progress, motion.intensity, motion.turbulence);
    const core = this.core;
    if (core) {
      core.rotation.set(state.wobble * 0.32, state.spin, state.wobble * 0.18);
      core.scale.setScalar(state.breathe);
      core.position.set(state.drift * 0.4, state.drift * 0.22 + state.wobble * 0.06, 0);
      if (object === 'ribbon') core.rotation.x = 1.08 + state.wobble * 0.22;
      if (object === 'cloth') {
        core.rotation.set(-0.42 + state.wobble * 0.2, state.wobble * 0.26, state.drift * 0.1);
        core.scale.set(state.breathe, state.breathe, 1);
      }
    }
    const satellites = this.satellites;
    if (satellites) {
      const children = satellites.children;
      for (let i = 0; i < children.length; i++) {
        const sat = children[i]!;
        const lane = 1.75 + i * 0.42;
        const angle = state.spin * (i % 2 ? -0.6 : 0.85) + (i * Math.PI * 2) / Math.max(1, children.length);
        const lift = seededNoise(13 + i * 9, progress * 3 + i) * (0.55 + motion.turbulence);
        sat.position.set(Math.cos(angle) * lane, lift, Math.sin(angle) * lane * 0.7 - 0.5);
        sat.rotation.set(state.spin * 0.8 + i, state.spin * 1.3 - i, state.wobble * 0.5);
        sat.scale.setScalar((0.55 + (i % 3) * 0.32) * (1 + 0.16 * Math.sin(progress * Math.PI * 2 * (1 + i * 0.5))));
      }
      satellites.rotation.y = state.spin * 0.25;
    }
    if (this.keyLight) this.keyLight.position.set(2.6 + state.drift * 0.6, 2.9 - state.wobble * 0.4, 3.4);
    if (this.rimLight) this.rimLight.position.set(-3.1 - state.drift * 0.5, -1.4 + state.wobble * 0.5, -2.2);
    if (this.spark) {
      this.spark.position.set(Math.cos(progress * Math.PI * 2) * 2.1, Math.sin(progress * Math.PI * 2) * 1.5, 2.1);
      this.spark.intensity = 7 + 3.5 * (0.5 + 0.5 * Math.sin(progress * Math.PI * 4));
    }
    if (this.backdrop) {
      this.backdrop.position.set(camera.position.x * 0.5, camera.position.y * 0.5, -14);
      this.backdrop.quaternion.copy(camera.quaternion);
    }
    renderer.render(scene, camera);
  }

  private teardown(): void {
    this.stop();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    for (const geometry of this.geometries) geometry.dispose();
    this.geometries.length = 0;
    for (const material of this.materials) material.dispose();
    this.materials.length = 0;
    const renderer = this.renderer;
    if (renderer) {
      renderer.setAnimationLoop(null);
      renderer.dispose();
      try {
        renderer.forceContextLoss();
      } catch {
        void 0;
      }
    }
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.core = null;
    this.satellites = null;
    this.backdrop = null;
    this.backdropMaterial = null;
    this.keyLight = null;
    this.rimLight = null;
    this.spark = null;
  }
}
