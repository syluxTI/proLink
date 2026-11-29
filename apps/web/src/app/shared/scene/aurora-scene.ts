import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, untracked, viewChild } from '@angular/core';
import { Color, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, WebGLRenderer } from 'three';
import { MotionService } from '../../core/motion/motion';
import { ThemeService } from '../../core/theme/theme';

const VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 1.0);
}`;

const FRAGMENT = `
precision highp float;
uniform float uTime;
uniform vec2 uRes;
uniform vec2 uMouse;
uniform vec3 uBg;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
uniform float uAlpha;
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}
void main() {
  vec2 uv = vUv;
  vec2 asp = vec2(uRes.x / max(uRes.y, 1.0), 1.0);
  vec2 p = uv * asp;
  float t = uTime * 0.07;
  vec2 m = (uMouse - 0.5) * asp * 0.5;
  float n1 = fbm(p * 1.5 + vec2(t, -t * 0.7) + m * 0.35);
  float n2 = fbm(p * 2.1 - vec2(t * 0.6, t) + n1 * 0.9);
  float n3 = fbm(p * 1.1 + vec2(-t * 0.4, t * 0.5) - m * 0.25 + n2 * 0.6);
  vec3 col = uBg;
  col = mix(col, uC1, smoothstep(0.38, 0.86, n1) * 0.95);
  col = mix(col, uC2, smoothstep(0.42, 0.92, n2) * 0.85);
  col = mix(col, uC3, smoothstep(0.46, 0.96, n3) * 0.75);
  float vig = smoothstep(1.25, 0.25, length(uv - 0.5) * 1.1);
  float grain = (hash(gl_FragCoord.xy + uTime) - 0.5) * 0.035;
  gl_FragColor = vec4(col + grain, uAlpha * vig);
}`;

@Component({
  selector: 'app-aurora-scene',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!hidden()) {
      <canvas #canvas aria-hidden="true"></canvas>
    }
  `,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      display: block;
      overflow: hidden;
      pointer-events: none;
    }
    canvas {
      width: 100%;
      height: 100%;
      display: block;
    }
  `,
})
export class AuroraScene {
  readonly accent = input('#F0EEE6');
  readonly intensity = input(1);
  readonly interactive = input(true);
  readonly maxPixelRatio = input(1.5);
  readonly fps = input(0);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly motion = inject(MotionService);
  private readonly theme = inject(ThemeService);
  private readonly destroyRef = inject(DestroyRef);

  readonly hidden = computed(() => this.theme.resolved() === 'light');
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  private renderer?: WebGLRenderer;
  private material?: ShaderMaterial;
  private frame = 0;
  private running = false;
  private visible = true;
  private readonly mouse = new Vector2(0.5, 0.5);
  private readonly mouseTarget = new Vector2(0.5, 0.5);
  private start = performance.now();

  constructor() {
    effect(() => {
      const canvas = this.canvasRef()?.nativeElement;
      untracked(() => {
        if (!canvas) this.dispose();
        else if (!this.renderer) this.init(canvas);
      });
    });
    effect(() => {
      const accent = this.accent();
      untracked(() => this.applyColors(accent, true));
    });
    this.destroyRef.onDestroy(() => this.dispose());
  }

  private init(canvas: HTMLCanvasElement): void {
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'low-power' });
    } catch {
      return;
    }
    this.renderer = renderer;
    renderer.setPixelRatio(Math.min(this.document.defaultView?.devicePixelRatio ?? 1, this.maxPixelRatio()));
    renderer.setClearColor(0x000000, 0);

    const scene = new Scene();
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.material = new ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uRes: { value: new Vector2(1, 1) },
        uMouse: { value: this.mouse },
        uBg: { value: new Color('#f5f5f7') },
        uC1: { value: new Color(this.accent()) },
        uC2: { value: new Color(this.accent()) },
        uC3: { value: new Color(this.accent()) },
        uAlpha: { value: this.intensity() },
      },
    });
    scene.add(new Mesh(new PlaneGeometry(2, 2), this.material));
    this.applyColors(this.accent(), true);

    const resize = () => {
      const { clientWidth, clientHeight } = this.host.nativeElement;
      if (!clientWidth || !clientHeight) return;
      renderer.setSize(clientWidth, clientHeight, false);
      (this.material!.uniforms['uRes']!.value as Vector2).set(clientWidth, clientHeight);
      if (!this.running) renderer.render(scene, camera);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(this.host.nativeElement);
    resize();

    const io = new IntersectionObserver(([entry]) => {
      this.visible = entry?.isIntersecting ?? true;
      if (this.visible && !this.running) this.loop(scene, camera);
    });
    io.observe(this.host.nativeElement);

    const view = this.document.defaultView;
    const onMove = (event: PointerEvent) => {
      if (!this.interactive()) return;
      this.mouseTarget.set(event.clientX / (view?.innerWidth ?? 1), 1 - event.clientY / (view?.innerHeight ?? 1));
    };
    const onVisibility = () => {
      if (this.document.hidden) this.running = false;
      else if (this.visible && !this.running) this.loop(scene, camera);
    };
    view?.addEventListener('pointermove', onMove, { passive: true });
    this.document.addEventListener('visibilitychange', onVisibility);
    this.destroyRef.onDestroy(() => {
      observer.disconnect();
      io.disconnect();
      view?.removeEventListener('pointermove', onMove);
      this.document.removeEventListener('visibilitychange', onVisibility);
    });

    if (this.motion.reducedMotion()) {
      this.material.uniforms['uTime']!.value = 12;
      renderer.render(scene, camera);
      return;
    }
    this.loop(scene, camera);
  }

  private loop(scene: Scene, camera: OrthographicCamera): void {
    if (!this.renderer || !this.material) return;
    this.running = true;
    const minStep = this.fps() > 0 ? 1000 / this.fps() : 0;
    let last = 0;
    const tick = (now: number) => {
      if (!this.running || !this.visible || this.document.hidden || !this.renderer || !this.material) {
        this.running = false;
        return;
      }
      this.frame = requestAnimationFrame(tick);
      if (minStep && now - last < minStep) return;
      last = now;
      this.mouse.lerp(this.mouseTarget, minStep ? 0.09 : 0.04);
      this.material.uniforms['uTime']!.value = (performance.now() - this.start) / 1000;
      this.material.uniforms['uAlpha']!.value = this.intensity();
      this.renderer.render(scene, camera);
    };
    this.frame = requestAnimationFrame(tick);
  }

  private applyColors(accent: string, dark: boolean): void {
    if (!this.material) return;
    const base = new Color(accent);
    const hsl = { h: 0, s: 0, l: 0 };
    base.getHSL(hsl);
    const c1 = new Color().setHSL(hsl.h, Math.min(1, hsl.s * 0.9), dark ? 0.32 : 0.74);
    const c2 = new Color().setHSL((hsl.h + 0.12) % 1, Math.min(1, hsl.s * 0.95), dark ? 0.27 : 0.8);
    const c3 = new Color().setHSL((hsl.h + 0.86) % 1, Math.min(1, hsl.s * 0.85), dark ? 0.22 : 0.84);
    (this.material.uniforms['uBg']!.value as Color).set(dark ? '#070708' : '#f0eee6');
    (this.material.uniforms['uC1']!.value as Color).copy(c1);
    (this.material.uniforms['uC2']!.value as Color).copy(c2);
    (this.material.uniforms['uC3']!.value as Color).copy(c3);
  }

  private dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.frame);
    this.material?.dispose();
    this.renderer?.dispose();
    this.renderer = undefined;
  }
}
