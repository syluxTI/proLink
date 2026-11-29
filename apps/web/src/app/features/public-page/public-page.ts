import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { animate, spring, stagger, utils } from 'animejs';
import type { PublicLink, PublicPage as PublicPageData } from '../../core/api/api.types';
import { PublicService } from '../../core/api/public.service';
import { defaultBackground } from '../../core/api/trailer.types';
import { MotionService } from '../../core/motion/motion';
import { brandLine, displayHandle, platformMeta } from '../../core/platforms/platforms';
import { BioBackground } from '../../shared/bio-background/bio-background';
import { COLUMN_RESOLUTION, centeredTileLayout } from '../../shared/grid/tile-layout';
import { MiniScreen } from '../../shared/mini-screen/mini-screen';
import { PlatformIcon } from '../../shared/platform-icon/platform-icon';
import { ToastService } from '../../shared/toast/toast';

const EXIT_MS = 340;

@Component({
  selector: 'app-public-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, BioBackground, MiniScreen, PlatformIcon],
  host: {
    '[style.--accent]': 'page()?.accentColor ?? null',
    '[class.light]': 'lightSurface()',
    '(keydown.escape)': 'close()',
  },
  templateUrl: './public-page.html',
  styleUrl: './public-page.scss',
})
export class PublicPage {
  readonly username = input.required<string>();

  private readonly service = inject(PublicService);
  private readonly router = inject(Router);
  private readonly title = inject(Title);
  private readonly toast = inject(ToastService);
  private readonly document = inject(DOCUMENT);
  private readonly motion = inject(MotionService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  readonly page = signal<PublicPageData | null>(null);
  readonly status = signal<'loading' | 'ready' | 'missing'>('loading');
  readonly opened = signal<PublicLink | null>(null);
  readonly origin = signal('50% 60%');
  readonly cols = signal(this.measureCols());
  readonly tracks = computed(() => this.cols() * COLUMN_RESOLUTION);
  readonly layout = computed(() => centeredTileLayout(this.page()?.links ?? [], this.cols()));
  readonly sheetLight = computed(() => {
    const theme = this.page()?.theme ?? 'DARK';
    if (theme === 'LIGHT') return true;
    if (theme === 'DARK') return false;
    return this.document.defaultView?.matchMedia?.('(prefers-color-scheme: light)').matches ?? false;
  });
  readonly pageUrl = computed(() => `${this.document.location.origin}/${this.page()?.username ?? this.username()}`);
  readonly lightSurface = computed(() => {
    const data = this.page();
    if (!data) return false;
    const bg = data.background ?? defaultBackground(data.accentColor);
    const colors = bg.style === 'IMAGE' ? [bg.colors[0] ?? '#000000'] : bg.colors;
    const lum = colors.reduce((sum, c) => sum + luminance(c), 0) / Math.max(1, colors.length);
    return lum * (1 - bg.overlay) > 0.5;
  });
  readonly initials = computed(() =>
    (this.page()?.displayName ?? '?')
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p.charAt(0).toUpperCase())
      .join(''),
  );

  private closing = false;
  private exitTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const username = this.username();
      untracked(() => void this.load(username));
    });
    const view = this.document.defaultView;
    if (view) {
      const sync = () => this.cols.set(this.measureCols());
      view.addEventListener('resize', sync, { passive: true });
      view.addEventListener('orientationchange', sync);
      this.destroyRef.onDestroy(() => {
        view.removeEventListener('resize', sync);
        view.removeEventListener('orientationchange', sync);
      });
    }
    this.destroyRef.onDestroy(() => {
      if (this.exitTimer) clearTimeout(this.exitTimer);
      this.lockScroll(false);
    });
  }

  private measureCols(): number {
    const width = this.document.defaultView?.innerWidth ?? 1280;
    return width >= 640 ? 4 : 2;
  }

  area(link: PublicLink): { column: string; row: string } {
    const placement = this.layout().get(link.id);
    if (!placement) return { column: 'auto', row: 'auto' };
    return {
      column: `${placement.col} / span ${placement.colSpan}`,
      row: `${placement.row} / span ${placement.rowSpan}`,
    };
  }

  brandFor(link: PublicLink): string {
    return brandLine(platformMeta(link.platform).color);
  }

  private async load(username: string): Promise<void> {
    this.status.set('loading');
    try {
      const data = await this.service.getPage(username);
      this.page.set(data);
      this.status.set('ready');
      this.title.setTitle(`${data.displayName} — LoopGate`);
      afterNextRender(() => this.enter(), { injector: this.injector });
    } catch {
      this.status.set('missing');
      await this.router.navigateByUrl('/404', { skipLocationChange: true });
    }
  }

  private enter(): void {
    const root = this.host.nativeElement;
    const header = root.querySelectorAll('.hero > *');
    const tiles = root.querySelectorAll('.tile');
    if (this.motion.reducedMotion()) {
      utils.set([...header, ...tiles], { opacity: 1, translateY: 0, scale: 1 });
      return;
    }
    animate(header, { opacity: [0, 1], translateY: [18, 0], delay: stagger(80), duration: 800, ease: 'outCubic' });
    animate(tiles, {
      opacity: [0, 1],
      translateY: [26, 0],
      scale: [0.92, 1],
      delay: stagger(55, { start: 200 }),
      duration: 850,
      ease: spring({ stiffness: 220, damping: 20 }),
      onComplete: () => utils.set(tiles, { opacity: 1, translateY: 0, scale: 1 }),
    });
  }

  open(link: PublicLink, event?: MouseEvent): void {
    if (this.closing) return;
    if (this.exitTimer) clearTimeout(this.exitTimer);
    const target = (event?.currentTarget as HTMLElement | null) ?? null;
    const view = this.document.defaultView;
    if (target && view) {
      const rect = target.getBoundingClientRect();
      const x = ((rect.left + rect.width / 2) / view.innerWidth) * 100;
      const y = ((rect.top + rect.height / 2) / view.innerHeight) * 100;
      this.origin.set(`${x.toFixed(1)}% ${y.toFixed(1)}%`);
    } else {
      this.origin.set('50% 60%');
    }
    this.lockScroll(true);
    this.opened.set(link);
    if (this.motion.reducedMotion()) return;
    afterNextRender(() => this.animateOpen(), { injector: this.injector });
  }

  private animateOpen(): void {
    const screen = this.host.nativeElement.querySelector<HTMLElement>('.app-screen');
    if (!screen) return;
    const media = screen.querySelector('.hero-media');
    const texts = screen.querySelectorAll('.hero-title, .hero-handle');
    const sheet = screen.querySelector('.sheet');
    const close = screen.querySelector('.close');

    utils.set(screen, { opacity: 0, scale: 0.35, borderRadius: '40px' });
    animate(screen, { opacity: [0, 1], scale: [0.35, 1], borderRadius: ['40px', '0px'], duration: 520, ease: 'outQuint' });
    if (media) animate(media, { scale: [0.5, 1], rotate: [-6, 0], opacity: [0, 1], duration: 800, delay: 120, ease: spring({ stiffness: 220, damping: 14 }) });
    if (texts.length) animate(texts, { translateY: [16, 0], opacity: [0, 1], delay: stagger(70, { start: 220 }), duration: 600, ease: 'outCubic' });
    if (sheet) animate(sheet, { translateY: [60, 0], opacity: [0, 1], duration: 700, delay: 180, ease: spring({ stiffness: 200, damping: 20 }) });
    if (close) animate(close, { opacity: [0, 1], duration: 400, delay: 320, ease: 'outCubic' });
  }

  close(): void {
    if (!this.opened() || this.closing) return;
    const screen = this.host.nativeElement.querySelector<HTMLElement>('.app-screen');
    if (!screen || this.motion.reducedMotion()) {
      this.lockScroll(false);
      this.opened.set(null);
      return;
    }
    this.closing = true;
    animate(screen, { scale: [1, 0.3], opacity: [1, 0], borderRadius: ['0px', '40px'], duration: 320, ease: 'inOutQuart' });
    this.exitTimer = setTimeout(() => {
      this.exitTimer = null;
      this.closing = false;
      this.lockScroll(false);
      this.opened.set(null);
    }, EXIT_MS);
  }

  private lockScroll(locked: boolean): void {
    this.document.documentElement.style.overflow = locked ? 'hidden' : '';
  }

  metaFor(link: PublicLink) {
    return platformMeta(link.platform);
  }

  prettyUrl(url: string): string {
    return url.replace(/^https?:\/\//, '').replace(/^mailto:/, '').replace(/\/$/, '');
  }

  track(link: PublicLink): void {
    const data = this.page();
    if (data) this.service.registerClick(data.username, link.id);
  }

  labelFor(link: PublicLink): string {
    return link.label?.trim() || platformMeta(link.platform).name;
  }

  handleFor(link: PublicLink): string {
    return displayHandle(link.platform, link.handle, link.url);
  }

  ctaFor(link: PublicLink): string {
    return platformMeta(link.platform).cta;
  }

  async share(): Promise<void> {
    const data = this.page();
    if (!data) return;
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (nav.share) {
      try {
        await nav.share({ title: data.displayName, text: data.headline ?? '', url: this.pageUrl() });
        return;
      } catch {
        return;
      }
    }
    await this.copy();
  }

  async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.pageUrl());
      this.toast.success('Link copiado!');
    } catch {
      this.toast.error('Não foi possível copiar o link.');
    }
  }
}

function luminance(hex: string): number {
  const value = hex.replace('#', '');
  if (value.length !== 6) return 0;
  const channel = (i: number) => {
    const c = parseInt(value.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}
