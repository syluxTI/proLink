import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { animate, spring, stagger, utils } from 'animejs';
import type { PublicLink, PublicPage as PublicPageData } from '../../core/api/api.types';
import { PublicService } from '../../core/api/public.service';
import { defaultBackground } from '../../core/api/trailer.types';
import { MotionService } from '../../core/motion/motion';
import { displayHandle, platformMeta } from '../../core/platforms/platforms';
import { BioBackground } from '../../shared/bio-background/bio-background';
import { MiniScreen } from '../../shared/mini-screen/mini-screen';
import { PlatformIcon } from '../../shared/platform-icon/platform-icon';
import { ToastService } from '../../shared/toast/toast';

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

  readonly page = signal<PublicPageData | null>(null);
  readonly status = signal<'loading' | 'ready' | 'missing'>('loading');
  readonly opened = signal<PublicLink | null>(null);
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

  constructor() {
    effect(() => {
      const username = this.username();
      untracked(() => void this.load(username));
    });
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

  open(link: PublicLink): void {
    if (this.closing) return;
    this.opened.set(link);
    afterNextRender(
      () => {
        const dialog = this.host.nativeElement.querySelector<HTMLElement>('.lightbox');
        const card = dialog?.querySelector<HTMLElement>('.lightbox-card');
        if (!dialog || !card || this.motion.reducedMotion()) return;
        animate(dialog, { opacity: [0, 1], duration: 260, ease: 'outQuad' });
        animate(card, { opacity: [0, 1], scale: [0.86, 1], translateY: [24, 0], duration: 700, ease: spring({ stiffness: 210, damping: 18 }) });
      },
      { injector: this.injector },
    );
  }

  close(): void {
    const dialog = this.host.nativeElement.querySelector<HTMLElement>('.lightbox');
    if (!this.opened() || this.closing) return;
    if (!dialog || this.motion.reducedMotion()) {
      this.opened.set(null);
      return;
    }
    this.closing = true;
    animate(dialog, {
      opacity: [1, 0],
      duration: 220,
      ease: 'inQuad',
      onComplete: () => {
        this.closing = false;
        this.opened.set(null);
      },
    });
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
