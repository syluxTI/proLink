import { InsightsService } from '../../core/insights/insights.service';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { animate, spring, stagger, utils } from 'animejs';
import type { PublicLink, PublicPage as PublicPageData } from '../../core/api/api.types';
import { PublicService } from '../../core/api/public.service';
import { ConsentService } from '../../core/consent/consent.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { SeoService } from '../../core/i18n/seo.service';
import { PlatformTextService } from '../../core/platforms/platform-text';
import { defaultBackground } from '../../core/api/trailer.types';
import { normalizeLayout, slotHasMedia, type MediaSlot } from '../../core/layout/page-layout';
import { BrandTitle } from '../../shared/brand-title/brand-title';
import { MotionService } from '../../core/motion/motion';
import { brandLine, displayHandle, platformMeta } from '../../core/platforms/platforms';
import { BioBackground } from '../../shared/bio-background/bio-background';
import { COLUMN_RESOLUTION, centeredTileLayout } from '../../shared/grid/tile-layout';
import { MiniScreen } from '../../shared/mini-screen/mini-screen';
import { PlatformIcon } from '../../shared/platform-icon/platform-icon';
import { ToastService } from '../../shared/toast/toast';
import { TrailerPlayer } from '../../shared/trailer-player/trailer-player';
import { RichText } from '../../shared/rich-text/rich-text';
import { LocaleSwitch } from '../../shared/locale-switch/locale-switch';

const EXIT_MS = 760;
const VIDEO_FILE = /\.(mp4|webm|mov|m4v)(\?|#|$)/i;

interface HeroMedia {
  kind: 'video' | 'image' | 'trailer' | 'brand';
  url: string | null;
  muted: boolean;
}

@Component({
  selector: 'app-public-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, RouterLink, BioBackground, BrandTitle, MiniScreen, PlatformIcon, TrailerPlayer, RichText, LocaleSwitch],
  host: {
    '[style.--accent]': 'page()?.accentColor ?? null',
    '[style.--accent-ink]': 'accentInk()',
    '[class.light]': 'lightSurface()',
    '(keydown.escape)': 'close()',
  },
  templateUrl: './public-page.html',
  styleUrl: './public-page.scss',
})
export class PublicPage {
  readonly username = input.required<string>();

  private readonly service = inject(PublicService);
  private readonly consent = inject(ConsentService);
  private readonly insights = inject(InsightsService);
  private readonly router = inject(Router);
  private readonly seo = inject(SeoService);
  readonly i18n = inject(I18nService);
  readonly platformText = inject(PlatformTextService);
  readonly t = this.i18n.t;
  private readonly toast = inject(ToastService);
  private readonly document = inject(DOCUMENT);
  private readonly motion = inject(MotionService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  readonly page = signal<PublicPageData | null>(null);
  readonly status = signal<'loading' | 'ready' | 'missing'>('loading');
  readonly opened = signal<PublicLink | null>(null);
  readonly broken = signal<string | null>(null);
  readonly cols = signal(this.measureCols());
  readonly tracks = computed(() => this.cols() * COLUMN_RESOLUTION);
  readonly layout = computed(() => centeredTileLayout(this.page()?.links ?? [], this.cols()));
  readonly pageUrl = computed(() => `${this.document.location.origin}/${this.page()?.username ?? this.username()}`);
  readonly lightSurface = computed(() => {
    const data = this.page();
    if (!data) return false;
    const bg = data.background ?? defaultBackground(data.accentColor);
    const colors = bg.style === 'IMAGE' ? [bg.colors[0] ?? '#000000'] : bg.colors;
    const lum = colors.reduce((sum, c) => sum + luminance(c), 0) / Math.max(1, colors.length);
    return lum * (1 - bg.overlay) > 0.5;
  });
  readonly accentInk = computed(() => readableInk(this.page()?.accentColor ?? '#0066FF'));
  readonly pageLayout = computed(() => {
    const data = this.page();
    return data?.layout ? normalizeLayout(data.layout, data.accentColor) : null;
  });
  readonly heroImage = computed(() => this.pageLayout()?.hero.imageUrl ?? null);
  readonly brandText = computed(() => this.pageLayout()?.title.text?.trim() || null);
  readonly slots = computed<MediaSlot[]>(() => this.pageLayout()?.slots ?? []);
  readonly visibleSlots = computed<MediaSlot[]>(() =>
    this.slots().filter((slot) => slotHasMedia(slot) || this.slotLink(slot) !== null),
  );
  readonly iconStyle = computed(() => this.pageLayout()?.icons ?? null);
  readonly iconItems = computed(() => this.page()?.socialIcons ?? []);
  slotLabel(slot: MediaSlot): string {
    return this.t('bio.openAria', { label: slot.platform ? this.platformText.name(slot.platform) : (slot.url ?? '') });
  }

  slotLink(slot: MediaSlot) {
    if (slot.source !== 'AI' || !slot.platform) return null;
    return this.page()?.links.find((link) => link.platform === slot.platform && link.trailer) ?? null;
  }

  readonly iconRadius = computed(() => {
    const shape = this.iconStyle()?.shape ?? 'SQUIRCLE';
    if (shape === 'ROUND') return '999px';
    return shape === 'SQUARE' ? '8px' : '30%';
  });
  readonly hero = computed<HeroMedia>(() => {
    const link = this.opened();
    const brand: HeroMedia = { kind: 'brand', url: null, muted: true };
    if (!link) return brand;
    const broken = this.broken();
    const chosen = link.coverUrl && link.coverUrl !== broken ? link.coverUrl : null;
    if (chosen) {
      const video = link.coverType === 'VIDEO' || VIDEO_FILE.test(chosen);
      return { kind: video ? 'video' : 'image', url: chosen, muted: link.coverMuted ?? true };
    }
    if (link.trailer) return { kind: 'trailer', url: null, muted: true };
    const auto = link.autoCoverUrl && link.autoCoverUrl !== broken ? link.autoCoverUrl : null;
    if (auto) {
      const video = link.autoCoverType === 'VIDEO' || VIDEO_FILE.test(auto);
      return { kind: video ? 'video' : 'image', url: auto, muted: true };
    }
    const preview = link.preview?.image;
    if (preview && preview !== broken) return { kind: 'image', url: preview, muted: true };
    return brand;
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
      this.seo.clearDocument();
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
      this.seo.setDocument('seo.public.title', 'seo.public.description', { name: data.displayName });
      void this.reportAdVisit(data.username);
      this.insights.visit('PROFILE', data.username);
      afterNextRender(() => this.enter(), { injector: this.injector });
    } catch {
      this.status.set('missing');
      this.seo.clearDocument();
      await this.router.navigateByUrl('/404', { skipLocationChange: true });
    }
  }

  private async reportAdVisit(username: string): Promise<void> {
    const gclid = this.consent.readGclid();
    if (!gclid) return;
    try {
      const { reference } = await this.service.registerVisit(username, gclid);
      if (reference) this.consent.reportClientVisit({ username, reference });
    } catch {
      return;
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
    if (this.exitTimer) clearTimeout(this.exitTimer);
    this.lockScroll(true);
    this.broken.set(null);
    this.opened.set(link);
    afterNextRender(
      () => {
        this.playHeroVideo();
        if (!this.motion.reducedMotion()) this.animateOpen();
      },
      { injector: this.injector },
    );
  }

  dropMedia(event: Event): void {
    const element = event.target as HTMLImageElement | HTMLVideoElement;
    this.broken.set(element.getAttribute('src'));
  }

  private playHeroVideo(): void {
    const video = this.host.nativeElement.querySelector<HTMLVideoElement>('.app-screen video.media');
    if (!video) return;
    video.muted = this.hero().muted;
    void video.play().catch(() => {
      video.muted = true;
      void video.play().catch(() => undefined);
    });
  }

  private animateOpen(): void {
    const screen = this.host.nativeElement.querySelector<HTMLElement>('.app-screen');
    if (!screen) return;
    const veil = screen.querySelector<HTMLElement>('.veil');
    const panel = screen.querySelector<HTMLElement>('.panel');
    const media = screen.querySelector<HTMLElement>('.media');
    const back = screen.querySelector<HTMLElement>('.back');
    const icon = screen.querySelector<HTMLElement>('.hero-icon');
    const lines = screen.querySelectorAll<HTMLElement>('.stage-center .line');
    const sheet = screen.querySelector<HTMLElement>('.sheet');
    const panelHeight = panel?.offsetHeight ?? 0;

    utils.set(screen, { opacity: 1 });
    if (veil) utils.set(veil, { opacity: 0 });
    if (back) utils.set(back, { opacity: 0, translateY: -14 });
    if (icon) utils.set(icon, { opacity: 0, scale: 0.36, translateY: 26 });
    if (lines.length) utils.set(lines, { opacity: 0, translateY: '118%' });
    if (sheet) utils.set(sheet, { opacity: 0, translateY: 80 });

    if (veil) animate(veil, { opacity: [0, 1], duration: 560, ease: 'outQuad' });
    if (panel && panelHeight > 0) {
      utils.set(panel, { height: 0 });
      animate(panel, {
        height: [0, panelHeight],
        duration: 840,
        ease: 'outExpo',
        onComplete: () => {
          panel.style.height = '';
        },
      });
    }
    if (media) animate(media, { scale: [1.16, 1], duration: 1600, ease: 'outQuint' });
    if (back) animate(back, { opacity: [0, 1], translateY: [-14, 0], duration: 560, delay: 300, ease: 'outCubic' });
    if (icon) {
      animate(icon, {
        opacity: [0, 1],
        scale: [0.36, 1],
        translateY: [26, 0],
        duration: 1200,
        delay: 240,
        ease: spring({ stiffness: 168, damping: 11 }),
      });
    }
    if (lines.length) {
      animate(lines, {
        translateY: ['118%', '0%'],
        opacity: [0, 1],
        duration: 860,
        delay: stagger(95, { start: 400 }),
        ease: 'outExpo',
      });
    }
    if (sheet) {
      animate(sheet, {
        opacity: [0, 1],
        translateY: [80, 0],
        duration: 1000,
        delay: 240,
        ease: spring({ stiffness: 190, damping: 19 }),
      });
    }
  }

  private animateClose(screen: HTMLElement): void {
    const veil = screen.querySelector<HTMLElement>('.veil');
    const panel = screen.querySelector<HTMLElement>('.panel');
    const back = screen.querySelector<HTMLElement>('.back');
    const icon = screen.querySelector<HTMLElement>('.hero-icon');
    const lines = screen.querySelectorAll<HTMLElement>('.stage-center .line');
    const sheet = screen.querySelector<HTMLElement>('.sheet');
    const drop = (panel?.offsetHeight ?? 0) || 420;

    if (sheet) animate(sheet, { translateY: [0, 140], opacity: [1, 0], duration: 440, ease: 'inCubic' });
    if (lines.length) {
      animate(lines, {
        translateY: ['0%', '118%'],
        opacity: [1, 0],
        duration: 400,
        delay: stagger(65, { start: 50 }),
        ease: 'inCubic',
      });
    }
    if (icon) animate(icon, { translateY: [0, 62], opacity: [1, 0], duration: 440, delay: 140, ease: 'inCubic' });
    if (back) animate(back, { translateY: [0, 46], opacity: [1, 0], duration: 400, delay: 100, ease: 'inCubic' });
    if (panel) {
      animate(panel, { translateY: [0, drop], duration: 620, delay: 170, ease: 'inQuart' });
      animate(panel, { opacity: [1, 0], duration: 420, delay: 200, ease: 'inQuad' });
    }
    if (veil) animate(veil, { opacity: [1, 0], duration: 460, delay: 250, ease: 'inQuad' });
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
    this.animateClose(screen);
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
    return link.label?.trim() || this.platformText.name(link.platform);
  }

  handleFor(link: PublicLink): string {
    return displayHandle(link.platform, link.handle, link.url);
  }

  ctaFor(link: PublicLink): string {
    return this.platformText.cta(link.platform);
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
      this.toast.error(this.t('public.copyError'));
    }
  }
}

function readableInk(hex: string): string {
  const light = luminance(hex);
  const onWhite = 1.05 / (light + 0.05);
  const onBlack = (light + 0.05) / 0.05;
  return onWhite >= onBlack ? '#ffffff' : '#0b0b0d';
}

function luminance(hex: string): number {
  const raw = hex.trim().replace('#', '');
  const value = raw.length === 3 ? raw.replace(/./g, (c) => c + c) : raw;
  if (value.length !== 6) return 0;
  const channel = (i: number) => {
    const c = parseInt(value.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}
