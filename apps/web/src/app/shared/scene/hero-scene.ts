import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, inject } from '@angular/core';
import {
  AmbientLight,
  CanvasTexture,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  PerspectiveCamera,
  PointLight,
  SRGBColorSpace,
  Scene,
  Vector2,
  WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MotionService } from '../../core/motion/motion';
import { PLATFORM_LIST, type PlatformMeta } from '../../core/platforms/platforms';

interface Tile {
  mesh: Mesh;
  base: { x: number; y: number; z: number };
  phase: number;
  speed: number;
  spin: number;
}

const TILE_KEYS = ['INSTAGRAM', 'WHATSAPP', 'YOUTUBE', 'LINKEDIN', 'TIKTOK', 'GITHUB', 'SPOTIFY', 'X', 'TELEGRAM', 'PINTEREST', 'TWITCH', 'DISCORD', 'THREADS', 'BEHANCE'];

function makeIconTexture(meta: PlatformMeta, size = 256): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createLinearGradient(0, 0, size, size);
  const base = new Color(meta.color);
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  const light = new Color().setHSL(hsl.h, Math.min(1, hsl.s * 1.05), Math.min(0.9, hsl.l + 0.18));
  const darker = new Color().setHSL(hsl.h, hsl.s, Math.max(0.08, hsl.l - 0.12));
  gradient.addColorStop(0, `#${light.getHexString()}`);
  gradient.addColorStop(1, `#${darker.getHexString()}`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  ctx.save();
  const scale = (size * 0.56) / 24;
  ctx.translate(size * 0.22, size * 0.22);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffffff';
  ctx.fill(new Path2D(meta.path));
  ctx.restore();
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

@Component({
  selector: 'app-hero-scene',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<canvas #canvas aria-hidden="true"></canvas>`,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      display: block;
      pointer-events: none;
      overflow: hidden;
    }
    canvas {
      width: 100%;
      height: 100%;
      display: block;
    }
  `,
})
export class HeroScene {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly motion = inject(MotionService);
  private readonly destroyRef = inject(DestroyRef);

  private renderer?: WebGLRenderer;
  private frame = 0;
  private running = false;
  private visible = true;
  private readonly pointer = new Vector2(0, 0);
  private readonly pointerTarget = new Vector2(0, 0);
  private scrollProgress = 0;
  private readonly tiles: Tile[] = [];
  private readonly disposables: { dispose(): void }[] = [];

  constructor() {
    afterNextRender(() => this.init());
    this.destroyRef.onDestroy(() => this.dispose());
  }

  private init(): void {
    const canvas = this.host.nativeElement.querySelector('canvas');
    const view = this.document.defaultView;
    if (!canvas || !view) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }
    this.renderer = renderer;
    renderer.setPixelRatio(Math.min(view.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);

    const scene = new Scene();
    const camera = new PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 0, 14);

    scene.add(new AmbientLight(0xffffff, 0.75));
    const key = new DirectionalLight(0xffffff, 1.6);
    key.position.set(4, 6, 6);
    scene.add(key);
    const rim = new DirectionalLight(0xbfd4ff, 0.8);
    rim.position.set(-6, -3, -4);
    scene.add(rim);
    const glow = new PointLight(0x0066ff, 18, 30, 2);
    glow.position.set(0, -2, 4);
    scene.add(glow);

    const group = new Group();
    scene.add(group);
    const geometry = new RoundedBoxGeometry(1, 1, 0.24, 6, 0.22);
    this.disposables.push(geometry);
    const metas = PLATFORM_LIST.filter((p) => TILE_KEYS.includes(p.key)).sort((a, b) => TILE_KEYS.indexOf(a.key) - TILE_KEYS.indexOf(b.key));
    const count = metas.length;
    metas.forEach((meta, index) => {
      const texture = makeIconTexture(meta);
      const material = new MeshPhysicalMaterial({
        map: texture,
        roughness: 0.28,
        metalness: 0.08,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
        envMapIntensity: 0.6,
      });
      this.disposables.push(texture, material);
      const mesh = new Mesh(geometry, material);
      const ring = index % 2 === 0 ? 1 : 0;
      const angle = (index / count) * Math.PI * 2 + ring * 0.35;
      const radius = ring ? 5.6 : 4.2;
      const base = {
        x: Math.cos(angle) * radius * 1.55,
        y: Math.sin(angle) * radius * 0.6 + (ring ? 0.3 : -0.2),
        z: (ring ? -1.5 : 0.6) + Math.sin(index * 2.3) * 0.8,
      };
      const scale = ring ? 0.78 : 1;
      mesh.scale.setScalar(scale);
      mesh.position.set(base.x, base.y, base.z);
      mesh.rotation.set(Math.sin(index) * 0.3, Math.cos(index * 1.7) * 0.4, 0);
      group.add(mesh);
      this.tiles.push({ mesh, base, phase: index * 0.9, speed: 0.6 + (index % 3) * 0.15, spin: index % 2 === 0 ? 1 : -1 });
    });

    const resize = () => {
      const { clientWidth, clientHeight } = this.host.nativeElement;
      if (!clientWidth || !clientHeight) return;
      renderer.setSize(clientWidth, clientHeight, false);
      camera.aspect = clientWidth / clientHeight;
      camera.position.z = clientWidth < 720 ? 19 : 14;
      camera.updateProjectionMatrix();
      if (!this.running) renderer.render(scene, camera);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(this.host.nativeElement);
    resize();

    const io = new IntersectionObserver(([entry]) => {
      this.visible = entry?.isIntersecting ?? true;
      if (this.visible && !this.running) this.loop(scene, camera, group);
    });
    io.observe(this.host.nativeElement);

    const onMove = (event: PointerEvent) => {
      this.pointerTarget.set((event.clientX / view.innerWidth) * 2 - 1, -((event.clientY / view.innerHeight) * 2 - 1));
    };
    const onScroll = () => {
      const rect = this.host.nativeElement.getBoundingClientRect();
      this.scrollProgress = Math.min(1, Math.max(0, -rect.top / Math.max(rect.height, 1)));
    };
    const onVisibility = () => {
      if (this.document.hidden) this.running = false;
      else if (this.visible && !this.running) this.loop(scene, camera, group);
    };
    view.addEventListener('pointermove', onMove, { passive: true });
    view.addEventListener('scroll', onScroll, { passive: true });
    this.document.addEventListener('visibilitychange', onVisibility);
    this.destroyRef.onDestroy(() => {
      observer.disconnect();
      io.disconnect();
      view.removeEventListener('pointermove', onMove);
      view.removeEventListener('scroll', onScroll);
      this.document.removeEventListener('visibilitychange', onVisibility);
    });

    if (this.motion.reducedMotion()) {
      renderer.render(scene, camera);
      return;
    }
    this.loop(scene, camera, group);
  }

  private loop(scene: Scene, camera: PerspectiveCamera, group: Group): void {
    if (!this.renderer) return;
    this.running = true;
    const start = performance.now();
    const tick = () => {
      if (!this.running || !this.visible || this.document.hidden || !this.renderer) {
        this.running = false;
        return;
      }
      const t = (performance.now() - start) / 1000;
      this.pointer.lerp(this.pointerTarget, 0.05);
      group.rotation.y = this.pointer.x * 0.22 + Math.sin(t * 0.12) * 0.08 + this.scrollProgress * 0.9;
      group.rotation.x = -this.pointer.y * 0.16 + this.scrollProgress * 0.35;
      group.position.y = -this.scrollProgress * 3;
      for (const tile of this.tiles) {
        const { mesh, base, phase, speed, spin } = tile;
        mesh.position.y = base.y + Math.sin(t * speed + phase) * 0.35;
        mesh.position.x = base.x + Math.cos(t * speed * 0.6 + phase) * 0.18;
        mesh.rotation.y += 0.0025 * spin;
        mesh.rotation.x = Math.sin(t * 0.5 + phase) * 0.18;
      }
      this.renderer.render(scene, camera);
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  private dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.frame);
    for (const item of this.disposables) item.dispose();
    this.renderer?.dispose();
    this.renderer = undefined;
  }
}
