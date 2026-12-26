import { CdkDrag, CdkDragHandle, CdkDropList, type CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, signal } from '@angular/core';
import { animate, stagger } from 'animejs';
import { MotionService } from '../../core/motion/motion';
import { CountUpDirective } from '../../shared/motion/count-up.directive';
import { MagneticDirective } from '../../shared/motion/magnetic.directive';
import { TiltDirective } from '../../shared/motion/tilt.directive';
import { AuroraScene } from '../../shared/scene/aurora-scene';
import { BioBackground } from '../../shared/bio-background/bio-background';
import { ImagePicker } from '../../shared/image-picker/image-picker';
import { LiquidRange } from '../../shared/liquid-range/liquid-range';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type { Link, Profile, Theme } from '../../core/api/api.types';
import { ApiErrorService } from '../../core/api/api-errors';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocalizedRoutes } from '../../core/i18n/localized-routes';
import { PlatformTextService } from '../../core/platforms/platform-text';
import { MAX_UPLOAD_BYTES } from '../../core/api/uploads.service';
import { LinksService } from '../../core/api/links.service';
import { ProfileService } from '../../core/api/profile.service';
import { AuthService } from '../../core/auth/auth.service';
import { displayHandle } from '../../core/platforms/platforms';
import { BioScreen, type BioData } from '../../shared/bio-screen/bio-screen';
import { DeviceFrame } from '../../shared/device-frame/device-frame';
import { PlatformIcon } from '../../shared/platform-icon/platform-icon';
import { ToastService } from '../../shared/toast/toast';
import { Texture } from '../../shared/texture/texture';
import { TopNav } from '../../shared/top-nav/top-nav';
import { LinkEditor, type LinkEditorResult } from './link-editor/link-editor';
import { LayoutStudio } from './layout-studio/layout-studio';
import { ModelPicker } from './model-picker/model-picker';
import { VisualGuide } from './visual-guide/visual-guide';
import { PremiumGate } from '../../shared/premium-gate/premium-gate';
import { InstallPrompt } from '../../shared/install-prompt/install-prompt';
import { AccentPicker } from './accent-picker/accent-picker';
import { AccountCard } from './account-card/account-card';
import { PageTheme } from './page-theme/page-theme';
import { QuickPeek } from './quick-peek/quick-peek';
import { ProfileSection } from './profile-section/profile-section';
import { MediaGallery } from './gallery/gallery';
import { TrailerSheet } from './trailer-sheet/trailer-sheet';
import type { PublicLink } from '../../core/api/api.types';
import { BACKGROUND_PRESETS, BACKGROUND_STYLES, defaultBackground, nextTileSize, type BackgroundStyle, type PageBackground } from '../../core/api/trailer.types';
import { defaultLayout, normalizeLayout, type MediaSlot, type PageLayout } from '../../core/layout/page-layout';
import type { PagePreset } from '../../core/layout/page-presets';
import { ThemeService } from '../../core/theme/theme';
import { DashboardShellIntent, type DashboardShellHost } from '../../core/ui/dashboard-shell.intent';
import { ProfileViewIntent } from '../../core/ui/profile-view.intent';

const ACCENTS = ['#0066FF', '#5E5CE6', '#AF52DE', '#FF2D55', '#FF9500', '#34C759', '#00C7BE', '#1D1D1F'];

type DeckKey = 'redes' | 'perfil' | 'galeria' | 'visual';

const DECK_ORDER: DeckKey[] = ['redes', 'perfil', 'galeria', 'visual'];

type DockKey = 'telas' | 'analises' | 'galeria' | 'visual';

const DOCK_ORDER: DockKey[] = ['telas', 'analises', 'galeria', 'visual'];

type CanvasLayer = 'texto' | 'imagem' | 'icones' | 'fundos';

const COPIED_MS = 1800;
const STUDIO_SCROLL_OFFSET = 118;
const ANGLE_STYLES: BackgroundStyle[] = ['GRADIENT', 'DUOTONE', 'WAVES', 'OPART', 'GLASS', 'GRAIN', 'HALFTONE', 'KRAFT', 'AURORA', 'GRID', 'LOWPOLY', 'ISOMETRIC'];

@Component({
  selector: 'app-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, NgTemplateOutlet, RouterLink, TopNav, Texture, DeviceFrame, BioScreen, PlatformIcon, LinkEditor, CdkDropList, CdkDrag, CdkDragHandle, CountUpDirective, MagneticDirective, TiltDirective, AuroraScene, TrailerSheet, BioBackground, ImagePicker, LiquidRange, LayoutStudio, ModelPicker, VisualGuide, AccentPicker, AccountCard, PageTheme, QuickPeek, ProfileSection, MediaGallery, PremiumGate, InstallPrompt],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard {
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly themeService = inject(ThemeService);
  readonly auroraAccent = computed(() => (this.themeService.resolved() === 'light' ? '#0D0D0C' : '#F0EEE6'));

  private readonly auth = inject(AuthService);
  private readonly profiles = inject(ProfileService);
  private readonly linksApi = inject(LinksService);
  private readonly toast = inject(ToastService);
  private readonly document = inject(DOCUMENT);
  private readonly motion = inject(MotionService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly profileViewIntent = inject(ProfileViewIntent);
  private readonly shellIntent = inject(DashboardShellIntent);
  private readonly errors = inject(ApiErrorService);
  private readonly platformText = inject(PlatformTextService);
  readonly i18n = inject(I18nService);
  readonly urls = inject(LocalizedRoutes);
  readonly t = this.i18n.t;

  readonly accents = ACCENTS;
  readonly themes: { value: Theme; labelKey: string }[] = [
    { value: 'SYSTEM', labelKey: 'theme.auto' },
    { value: 'LIGHT', labelKey: 'theme.light' },
    { value: 'DARK', labelKey: 'theme.dark' },
  ];
  readonly maxImageSize = computed(() => this.i18n.formatBytes(MAX_UPLOAD_BYTES));

  readonly profile = signal<Profile | null>(null);
  readonly links = signal<Link[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);

  readonly username = signal('');
  readonly displayName = signal('');
  readonly headline = signal('');
  readonly bio = signal('');
  readonly avatarUrl = signal('');
  readonly accentColor = signal('#0066FF');
  readonly theme = signal<Theme>('SYSTEM');
  readonly isPublished = signal(true);
  readonly saving = signal(false);
  readonly saveError = signal<string | null>(null);

  readonly profileView = signal(false);
  readonly profileTab = signal<'perfil' | 'planos'>('perfil');
  readonly previewOpen = signal(false);
  readonly studioOpen = signal(false);
  readonly entered = signal(false);
  readonly editorOpen = signal(false);
  readonly editingLink = signal<Link | null>(null);
  readonly editorBusy = signal(false);
  readonly editorError = signal<string | null>(null);
  readonly busyLinkId = signal<string | null>(null);
  readonly editMode = signal(false);
  readonly tab = signal<'telas' | 'redes' | 'perfil'>('telas');
  readonly deck = signal<DeckKey>('redes');
  readonly decks: { key: DeckKey; labelKey: string; icon: string }[] = [
    {
      key: 'redes',
      labelKey: 'dashboard.tabs.networks',
      icon: 'M4 5a2 2 0 012-2h5v8H4V5zm9-2h5a2 2 0 012 2v4h-7V3zM4 13h7v8H6a2 2 0 01-2-2v-6zm9-2h7v8a2 2 0 01-2 2h-5V11z',
    },
    {
      key: 'galeria',
      labelKey: 'dashboard.tabs.gallery',
      icon: 'M4 6.5A2.5 2.5 0 016.5 4h11A2.5 2.5 0 0120 6.5v11a2.5 2.5 0 01-2.5 2.5h-11A2.5 2.5 0 014 17.5v-11zm2 9.9l3.8-3.5a1.3 1.3 0 011.8 0l2.6 2.5 1.6-1.5a1.3 1.3 0 011.8 0L18 15.3V6.5a.5.5 0 00-.5-.5h-11a.5.5 0 00-.5.5v9.9zM9 10.6a1.4 1.4 0 110-2.8 1.4 1.4 0 010 2.8z',
    },
    {
      key: 'visual',
      labelKey: 'dashboard.tabs.visual',
      icon: 'M12 3a9 9 0 000 18 2.4 2.4 0 002.4-2.4c0-.63-.24-1.2-.63-1.62a2.4 2.4 0 011.77-4.02H17A4 4 0 0021 9c0-3.31-4.03-6-9-6zm-4.8 9a1.2 1.2 0 110-2.4 1.2 1.2 0 010 2.4zm2.4-3.6a1.2 1.2 0 110-2.4 1.2 1.2 0 010 2.4zm4.8 0a1.2 1.2 0 110-2.4 1.2 1.2 0 010 2.4zm3.6 2.4a1.2 1.2 0 110-2.4 1.2 1.2 0 010 2.4z',
    },
  ];

  readonly deckIndex = computed(() => Math.max(0, this.decks.findIndex((item) => item.key === this.deck())));
  readonly docks: { key: DockKey; labelKey: string; icon: string }[] = [
    {
      key: 'telas',
      labelKey: 'dashboard.tabs.screens',
      icon: 'M4 5a2 2 0 012-2h5v8H4V5zm9-2h5a2 2 0 012 2v4h-7V3zM4 13h7v8H6a2 2 0 01-2-2v-6zm9-2h7v8a2 2 0 01-2 2h-5V11z',
    },
    {
      key: 'analises',
      labelKey: 'dashboard.tabs.analytics',
      icon: 'M4.5 20a1.5 1.5 0 01-1.5-1.5V5a1 1 0 112 0v13h13a1 1 0 110 2H4.5zm3-4a1 1 0 01-.78-1.63l3.3-4.1a1.6 1.6 0 012.3-.2l1.9 1.66 3.1-4.1a1 1 0 011.6 1.2l-3.6 4.78a1.6 1.6 0 01-2.33.2l-1.9-1.66-2.8 3.48A1 1 0 017.5 16z',
    },
    {
      key: 'galeria',
      labelKey: 'dashboard.tabs.gallery',
      icon: 'M4 6.5A2.5 2.5 0 016.5 4h11A2.5 2.5 0 0120 6.5v11a2.5 2.5 0 01-2.5 2.5h-11A2.5 2.5 0 014 17.5v-11zm2 9.9l3.8-3.5a1.3 1.3 0 011.8 0l2.6 2.5 1.6-1.5a1.3 1.3 0 011.8 0L18 15.3V6.5a.5.5 0 00-.5-.5h-11a.5.5 0 00-.5.5v9.9zM9 10.6a1.4 1.4 0 110-2.8 1.4 1.4 0 010 2.8z',
    },
    {
      key: 'visual',
      labelKey: 'dashboard.tabs.visual',
      icon: 'M12 3a9 9 0 000 18 2.4 2.4 0 002.4-2.4c0-.63-.24-1.2-.63-1.62a2.4 2.4 0 011.77-4.02H17A4 4 0 0021 9c0-3.31-4.03-6-9-6zm-4.8 9a1.2 1.2 0 110-2.4 1.2 1.2 0 010 2.4zm2.4-3.6a1.2 1.2 0 110-2.4 1.2 1.2 0 010 2.4zm4.8 0a1.2 1.2 0 110-2.4 1.2 1.2 0 010 2.4zm3.6 2.4a1.2 1.2 0 110-2.4 1.2 1.2 0 010 2.4z',
    },
  ];

  readonly canvasLayer = signal<CanvasLayer>('texto');
  readonly canvasLayers: { id: CanvasLayer; labelKey: string; icon: string }[] = [
    {
      id: 'texto',
      labelKey: 'layout.title.title',
      icon: 'M11.02 4.86a1.06 1.06 0 011.96 0l5.2 13.3a1.06 1.06 0 01-1.97.77l-1.23-3.14H9.02l-1.23 3.14a1.06 1.06 0 01-1.97-.77l5.2-13.3zM12 8.3l-2.15 5.49h4.3L12 8.3z',
    },
    {
      id: 'imagem',
      labelKey: 'layout.hero.title',
      icon: 'M4 6.5A2.5 2.5 0 016.5 4h11A2.5 2.5 0 0120 6.5v11a2.5 2.5 0 01-2.5 2.5h-11A2.5 2.5 0 014 17.5v-11zm2 9.9l3.8-3.5a1.3 1.3 0 011.8 0l2.6 2.5 1.6-1.5a1.3 1.3 0 011.8 0L18 15.3V6.5a.5.5 0 00-.5-.5h-11a.5.5 0 00-.5.5v9.9zM9 10.6a1.4 1.4 0 110-2.8 1.4 1.4 0 010 2.8z',
    },
    {
      id: 'icones',
      labelKey: 'layout.slots.title',
      icon: 'M5 4h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2zm0 2v12h14V6H5zm4 4.4a1.5 1.5 0 100-3 1.5 1.5 0 000 3zm6 0a1.5 1.5 0 100-3 1.5 1.5 0 000 3zm-6 6.2a1.5 1.5 0 100-3 1.5 1.5 0 000 3zm6 0a1.5 1.5 0 100-3 1.5 1.5 0 000 3z',
    },
    {
      id: 'fundos',
      labelKey: 'dashboard.profile.background',
      icon: 'M9 3.6h9.4a2 2 0 012 2V15a2 2 0 01-2 2H9a2 2 0 01-2-2V5.6a2 2 0 012-2zm.1 1.9a.1.1 0 00-.1.1V15c0 .06.04.1.1.1h9.2a.1.1 0 00.1-.1V5.6a.1.1 0 00-.1-.1H9.1zM4.6 7.4a.95.95 0 01.95.95v9.1c0 .5.4.9.9.9h8.3a.95.95 0 110 1.9H6.4a2.75 2.75 0 01-2.75-2.75V8.35A.95.95 0 014.6 7.4z',
    },
  ];

  readonly canvasIndex = computed(() => Math.max(0, this.canvasLayers.findIndex((item) => item.id === this.canvasLayer())));
  readonly dock = computed<DockKey>(() => {
    if (this.tab() === 'telas') return 'telas';
    const key = this.deck();
    return key === 'redes' || key === 'perfil' ? 'analises' : key;
  });
  readonly dockIndex = computed(() => Math.max(0, DOCK_ORDER.indexOf(this.dock())));
  readonly compact = computed(() => this.motion.compact());
  readonly dragDelay = { touch: 180, mouse: 0 };
  readonly claudeEnabled = signal(false);
  readonly trailerLink = signal<Link | null>(null);
  readonly trailerBusy = signal(false);
  readonly trailerError = signal<string | null>(null);
  readonly tasteNotes = signal('');
  private pendingHype: Link | null = null;
  readonly background = signal<PageBackground>(defaultBackground('#0066FF'));
  readonly layout = signal<PageLayout>(defaultLayout('#0066FF'));
  readonly focusSlot = signal<string | null>(null);
  readonly guideOpen = signal(false);
  readonly activeModel = signal<string | null>(null);
  readonly backgroundStyles = [...BACKGROUND_STYLES].sort((a, b) => {
    const pesoA = ANGLE_STYLES.indexOf(a.value);
    const pesoB = ANGLE_STYLES.indexOf(b.value);
    if (pesoA === pesoB) return 0;
    if (pesoA === -1) return 1;
    if (pesoB === -1) return -1;
    return pesoA - pesoB;
  });
  readonly backgroundPresets = BACKGROUND_PRESETS;
  private layoutTimer: ReturnType<typeof setTimeout> | null = null;
  private openProfileOnLoad = false;
  private swapping = false;

  readonly dirty = computed(() => {
    const p = this.profile();
    if (!p) return false;
    return (
      this.username().trim().toLowerCase() !== p.username ||
      this.displayName().trim() !== p.displayName ||
      this.headline().trim() !== (p.headline ?? '') ||
      this.bio().trim() !== (p.bio ?? '') ||
      this.avatarUrl().trim() !== (p.avatarUrl ?? '') ||
      this.accentColor().toUpperCase() !== p.accentColor.toUpperCase() ||
      this.theme() !== p.theme ||
      this.isPublished() !== p.isPublished ||
      this.tasteNotes().trim() !== (p.tasteNotes ?? '') ||
      JSON.stringify(this.background()) !== JSON.stringify(p.background ?? defaultBackground(p.accentColor)) ||
      JSON.stringify(this.layout()) !== JSON.stringify(p.layout ?? defaultLayout(p.accentColor))
    );
  });

  readonly preview = computed<BioData>(() => ({
    username: this.username().trim().toLowerCase() || 'voce',
    displayName: this.displayName().trim(),
    headline: this.headline().trim() || null,
    bio: this.bio().trim() || null,
    avatarUrl: this.avatarUrl().trim() || null,
    theme: this.theme(),
    accentColor: this.accentColor(),
    background: this.background(),
    layout: this.layout(),
    links: this.links()
      .filter((l) => l.isActive)
      .map((l) => ({
        id: l.id,
        platform: l.platform,
        label: l.label,
        handle: l.handle,
        url: l.url,
        tileSize: l.tileSize,
        coverUrl: l.coverUrl,
        preview: l.preview,
        trailer: l.trailer?.status === 'READY' ? l.trailer.script : null,
      })),
  }));

  readonly pageUrl = computed(() => `${this.document.location.origin}/${this.profile()?.username ?? ''}`);
  readonly urlPrefix = computed(() => `${this.document.location.origin.replace(/^https?:\/\//, '')}/`);
  readonly urlCopied = signal(false);
  readonly firstName = computed(() => this.displayName().trim().split(' ')[0] || this.t('dashboard.greetingFallback'));
  readonly totalClicks = computed(() => this.links().reduce((sum, l) => sum + l.clicks, 0));

  constructor() {
    const destroyRef = inject(DestroyRef);
    const shellHost: DashboardShellHost = {
      profileView: this.profileView,
      toggleProfile: () => this.toggleProfileView(),
    };
    this.shellIntent.register(shellHost);
    destroyRef.onDestroy(() => this.shellIntent.release(shellHost));
    this.openProfileOnLoad = this.profileViewIntent.consume();
    effect(() => {
      if (!this.profileViewIntent.requested()) return;
      this.profileViewIntent.consume();
      void this.setProfileView(true);
    });
    void this.load();
    this.linksApi
      .capabilities()
      .then((c) => this.claudeEnabled.set(c.claude))
      .catch(() => undefined);
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      const profile = await this.profiles.getMine();
      this.applyProfile(profile);
      if (this.openProfileOnLoad) {
        this.openProfileOnLoad = false;
        this.tab.set('perfil');
        this.profileView.set(true);
      }
      afterNextRender(() => this.enter(), { injector: this.injector });
    } catch (error) {
      this.loadError.set(this.errors.message(error, 'dashboard.error.load'));
    } finally {
      this.loading.set(false);
    }
  }

  private enter(): void {
    this.entered.set(true);
    if (this.motion.reducedMotion()) return;
    const root = this.host.nativeElement;
    animate(root.querySelectorAll('.page-head, .stats .stat, .block'), {
      opacity: [0, 1],
      translateY: [22, 0],
      delay: stagger(70),
      duration: 800,
      ease: 'outCubic',
    });
    const rows = root.querySelectorAll('.link-row');
    if (rows.length > 0) {
      animate(rows, { opacity: [0, 1], translateX: [-14, 0], delay: stagger(50, { start: 150 }), duration: 600, ease: 'outCubic' });
    }
    const stack = root.querySelectorAll('.editor .swap .stack > *');
    if (stack.length > 0) {
      animate(stack, { opacity: [0, 1], translateY: [20, 0], delay: stagger(60, { start: 120 }), duration: 700, ease: 'outCubic' });
    }
  }

  private rowFor(id: string): Element | null {
    return this.host.nativeElement.querySelector('.link-row[data-id="' + id + '"]');
  }

  private applyProfile(profile: Profile): void {
    this.profile.set(profile);
    this.links.set(profile.links);
    this.username.set(profile.username);
    this.displayName.set(profile.displayName);
    this.headline.set(profile.headline ?? '');
    this.bio.set(profile.bio ?? '');
    this.avatarUrl.set(profile.avatarUrl ?? '');
    this.accentColor.set(profile.accentColor);
    this.theme.set(profile.theme);
    this.isPublished.set(profile.isPublished);
    this.tasteNotes.set(profile.tasteNotes ?? '');
    this.background.set(profile.background ?? defaultBackground(profile.accentColor));
    this.layout.set(normalizeLayout(profile.layout, profile.accentColor));
    this.auth.patchUser({ hasProfile: true, username: profile.username });
  }

  async saveProfile(): Promise<void> {
    if (!this.dirty() || this.saving()) return;
    this.saving.set(true);
    this.saveError.set(null);
    try {
      const updated = await this.profiles.update({
        username: this.username().trim().toLowerCase(),
        displayName: this.displayName().trim(),
        headline: this.headline().trim() || null,
        bio: this.bio().trim() || null,
        avatarUrl: this.avatarUrl().trim() || null,
        accentColor: this.accentColor(),
        theme: this.theme(),
        isPublished: this.isPublished(),
        tasteNotes: this.tasteNotes().trim() || null,
        background: this.background(),
        layout: this.layout(),
      });
      this.applyProfile(updated);
      this.toast.success(this.t('dashboard.profile.saved'));
    } catch (error) {
      this.saveError.set(this.errors.message(error, 'dashboard.profile.saveError'));
    } finally {
      this.saving.set(false);
    }
  }

  discard(): void {
    const profile = this.profile();
    if (profile) this.applyProfile(profile);
  }

  toggleProfileView(): void {
    void this.setProfileView(!this.profileView());
  }

  private async setProfileView(on: boolean): Promise<void> {
    if (this.swapping || this.profileView() === on) return;
    this.swapping = true;
    const root = this.host.nativeElement;
    const gsap = this.motion.gsap;
    const reduced = this.motion.reducedMotion();
    try {
      const leaving = Array.from(root.querySelectorAll('.editor .swap'));
      if (!reduced && leaving.length > 0) {
        await gsap.to(leaving, {
          opacity: 0,
          y: on ? -28 : 28,
          scale: 0.985,
          duration: 0.5,
          ease: 'power2.inOut',
          stagger: { each: 0.06, from: on ? 'start' : 'end' },
        });
      }
      if (on) this.tab.set('perfil');
      else {
        this.deck.set('redes');
        this.tab.set('telas');
      }
      this.profileView.set(on);
      this.document.defaultView?.scrollTo({ top: 0, behavior: 'smooth' });
      afterNextRender(() => this.swapIn(on), { injector: this.injector });
    } finally {
      this.swapping = false;
    }
  }

  private swapIn(forward: boolean): void {
    const root = this.host.nativeElement;
    const gsap = this.motion.gsap;
    const entering = Array.from(root.querySelectorAll('.editor .swap'));
    if (entering.length === 0) return;
    if (this.motion.reducedMotion()) {
      gsap.set(entering, { opacity: 1, clearProps: 'transform' });
      return;
    }
    gsap.fromTo(
      entering,
      { opacity: 0, y: forward ? 36 : -36, scale: 0.97 },
      { opacity: 1, y: 0, scale: 1, duration: 1, ease: 'power3.out', stagger: { each: 0.09 }, clearProps: 'transform' },
    );
    const inner = Array.from(root.querySelectorAll('.editor .swap .stack > *, .editor .swap .stat'));
    if (inner.length > 0) {
      gsap.fromTo(
        inner,
        { opacity: 0, y: 18 },
        { opacity: 1, y: 0, duration: 0.8, delay: 0.14, ease: 'power3.out', stagger: 0.055, clearProps: 'transform' },
      );
    }
  }

  openEditor(link: Link | null = null): void {
    this.editingLink.set(link);
    this.editorError.set(null);
    this.editorOpen.set(true);
  }

  closeEditor(): void {
    if (this.editorBusy()) return;
    this.editorOpen.set(false);
    this.editingLink.set(null);
  }

  async handleEditorSave(result: LinkEditorResult): Promise<void> {
    this.editorBusy.set(true);
    this.editorError.set(null);
    try {
      if (result.id) {
        const updated = await this.linksApi.update(result.id, {
          platform: result.payload.platform,
          label: result.payload.label ?? null,
          handle: result.payload.handle ?? null,
          url: result.payload.url,
          coverUrl: result.payload.coverUrl ?? null,
          coverType: result.payload.coverType,
          coverMuted: result.payload.coverMuted,
        });
        this.links.update((list) => list.map((l) => (l.id === updated.id ? updated : l)));
        this.toast.success(this.t('dashboard.toast.linkUpdated'));
        if (result.generateTrailer) this.pendingHype = updated;
      } else {
        const created = await this.linksApi.create(result.payload);
        this.links.update((list) => [...list, created]);
        this.toast.success(this.t('dashboard.toast.linkAdded', { platform: this.platformText.name(created.platform) }));
        if (result.generateTrailer) this.pendingHype = created;
        afterNextRender(
          () => {
            const row = this.rowFor(created.id);
            if (row && !this.motion.reducedMotion()) animate(row, { opacity: [0, 1], scale: [0.95, 1], translateY: [12, 0], duration: 600, ease: 'outBack' });
            else if (row) (row as HTMLElement).style.opacity = '1';
          },
          { injector: this.injector },
        );
      }
      this.editorOpen.set(false);
      this.editingLink.set(null);
      const hype = this.pendingHype;
      this.pendingHype = null;
      if (hype) {
        this.openTrailer(hype);
        void this.generateTrailer(hype.trailer?.notes ?? '', 'hype');
      }
    } catch (error) {
      this.editorError.set(this.errors.message(error, 'dashboard.toast.linkSaveError'));
    } finally {
      this.editorBusy.set(false);
    }
  }

  async toggleLink(link: Link): Promise<void> {
    this.busyLinkId.set(link.id);
    try {
      const updated = await this.linksApi.update(link.id, { isActive: !link.isActive });
      this.links.update((list) => list.map((l) => (l.id === updated.id ? updated : l)));
    } catch (error) {
      this.toast.error(this.errors.message(error));
    } finally {
      this.busyLinkId.set(null);
    }
  }

  async removeLink(link: Link): Promise<void> {
    if (!confirm(this.t('dashboard.confirmRemove', { label: this.labelFor(link) }))) return;
    this.busyLinkId.set(link.id);
    try {
      await this.linksApi.remove(link.id);
      const row = this.rowFor(link.id);
      if (row && !this.motion.reducedMotion()) {
        await animate(row, { opacity: 0, translateX: 30, duration: 280, ease: 'inQuad' }).then();
      }
      this.links.update((list) => list.filter((l) => l.id !== link.id));
      this.toast.show(this.t('dashboard.toast.linkRemoved'));
    } catch (error) {
      this.toast.error(this.errors.message(error));
    } finally {
      this.busyLinkId.set(null);
    }
  }

  async drop(event: CdkDragDrop<Link[]>): Promise<void> {
    if (event.previousIndex === event.currentIndex) return;
    const previous = this.links();
    const next = [...previous];
    moveItemInArray(next, event.previousIndex, event.currentIndex);
    const state = this.motion.flip.getState(this.host.nativeElement.querySelectorAll('.link-row'));
    this.links.set(next);
    afterNextRender(
      () => this.motion.flip.from(state, { duration: 0.45, ease: 'power2.inOut', onComplete: () => this.motion.gsap.set('.link-row', { clearProps: 'transform,opacity' }) }),
      { injector: this.injector },
    );
    try {
      const ordered = await this.linksApi.reorder(next.map((l) => l.id));
      this.links.set(ordered);
    } catch (error) {
      this.links.set(previous);
      this.toast.error(this.errors.message(error, 'dashboard.toast.reorderError'));
    }
  }

  async copyUrl(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.pageUrl());
      this.toast.success(this.t('dashboard.toast.copied'));
      this.flashCopied();
    } catch {
      this.toast.error(this.t('dashboard.toast.copyError'));
    }
  }

  private flashCopied(): void {
    this.urlCopied.set(true);
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => this.urlCopied.set(false), COPIED_MS);
  }

  async sharePage(): Promise<void> {
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (nav.share) {
      try {
        await nav.share({ title: this.displayName(), url: this.pageUrl() });
        return;
      } catch {
        return;
      }
    }
    await this.copyUrl();
  }

  setPageTheme(value: Theme): void {
    if (this.theme() === value) return;
    this.theme.set(value);
    void this.saveProfile();
  }

  setBackgroundStyle(style: BackgroundStyle): void {
    this.background.update((b) => ({ ...b, style }));
  }

  setBackgroundColor(index: number, value: string): void {
    this.background.update((b) => {
      const colors = [...b.colors];
      while (colors.length <= index) colors.push(colors[colors.length - 1] ?? '#000000');
      colors[index] = value.toUpperCase();
      return { ...b, colors };
    });
  }

  applyPreset(colors: string[]): void {
    this.background.update((b) => ({ ...b, colors: [...colors] }));
  }

  setBackgroundOverlay(value: number): void {
    this.background.update((b) => ({ ...b, overlay: Math.min(0.9, Math.max(0, value)) }));
  }

  setBackgroundAngle(value: number): void {
    this.background.update((b) => ({ ...b, angle: Math.min(360, Math.max(0, value)) }));
  }

  setBackgroundImage(url: string): void {
    this.background.update((b) => ({ ...b, imageUrl: url.trim() || null }));
  }

  backgroundColor(index: number): string {
    const colors = this.background().colors;
    return colors[index] ?? colors[colors.length - 1] ?? '#000000';
  }

  setDock(next: DockKey): void {
    const current = this.dock();
    if (next === current) return;
    const target: DeckKey = next === 'telas' || next === 'analises' ? 'redes' : next;
    if (this.profileView()) {
      void this.setProfileView(false);
      this.deck.set(target);
      this.tab.set(next === 'telas' ? 'telas' : 'redes');
      return;
    }
    const body = this.host.nativeElement.querySelector<HTMLElement>('.deck-body');
    const from = body?.offsetHeight ?? 0;
    const forward = DOCK_ORDER.indexOf(next) > DOCK_ORDER.indexOf(current);
    this.tab.set(next === 'telas' ? 'telas' : 'redes');
    this.deck.set(target);
    this.document.defaultView?.scrollTo({ top: 0, behavior: 'smooth' });
    if (!body || next === 'telas' || this.motion.reducedMotion()) return;
    afterNextRender(() => this.slideDeck(body, from, forward), { injector: this.injector });
  }

  pickModel(model: PagePreset): void {
    this.background.update((current) => ({ ...current, ...model.background, imageUrl: null }));
    this.layout.update((current) => ({
      ...current,
      title: { ...current.title, ...model.title },
      icons: { ...model.icons, items: current.icons.items },
    }));
    this.activeModel.set(model.id);
  }

  setDeck(next: DeckKey): void {
    const current = this.deck();
    if (next === current) return;
    const body = this.host.nativeElement.querySelector<HTMLElement>('.deck-body');
    const from = body?.offsetHeight ?? 0;
    const forward = DECK_ORDER.indexOf(next) > DECK_ORDER.indexOf(current);
    this.tab.set(next === 'redes' ? 'telas' : 'redes');
    this.deck.set(next);
    if (!body || this.motion.reducedMotion()) return;
    afterNextRender(() => this.slideDeck(body, from, forward), { injector: this.injector });
  }

  private slideDeck(body: HTMLElement, from: number, forward: boolean): void {
    const card = body.firstElementChild as HTMLElement | null;
    const to = body.scrollHeight;
    body.style.height = `${from}px`;
    animate(body, {
      height: [from, to],
      duration: 420,
      ease: 'outQuint',
      onComplete: () => {
        body.style.height = 'auto';
      },
    });
    if (!card) return;
    animate(card, {
      opacity: [0, 1],
      translateX: [forward ? 34 : -34, 0],
      scale: [0.985, 1],
      duration: 400,
      ease: 'outQuint',
    });
  }

  toggleEdit(): void {
    this.editMode.update((v) => !v);
    this.toast.show(this.t(this.editMode() ? 'dashboard.toast.editOn' : 'dashboard.toast.editOff'));
  }

  private linkById(id: string): Link | null {
    return this.links().find((l) => l.id === id) ?? null;
  }

  onGalleryReorder(ordered: PublicLink[]): void {
    const byId = new Map(this.links().map((l) => [l.id, l]));
    const active = ordered.map((p) => byId.get(p.id)).filter((l): l is Link => Boolean(l));
    const inactive = this.links().filter((l) => !l.isActive);
    this.links.set([...active, ...inactive]);
    this.scheduleLayoutSave();
  }

  onGalleryCycleSize(target: PublicLink): void {
    this.links.update((list) => list.map((l) => (l.id === target.id ? { ...l, tileSize: nextTileSize(l.tileSize) } : l)));
    this.scheduleLayoutSave();
  }

  onGalleryRemove(target: PublicLink): void {
    const link = this.linkById(target.id);
    if (link) void this.removeLink(link);
  }

  onGalleryEdit(target: PublicLink): void {
    const link = this.linkById(target.id);
    if (link) this.openTrailer(link);
  }

  openTrailer(link: Link): void {
    this.trailerError.set(null);
    this.trailerLink.set(link);
  }

  onGalleryTrailer(target: PublicLink): void {
    const link = this.linkById(target.id);
    if (link) this.openTrailer(link);
  }

  styleSample(style: BackgroundStyle): PageBackground {
    return { ...this.background(), style, imageUrl: style === 'IMAGE' ? this.background().imageUrl : null };
  }

  onSlotPick(slot: MediaSlot): void {
    if (!this.editMode()) this.toggleEdit();
    this.studioOpen.set(true);
    this.focusSlot.set(null);
    this.focusSlot.set(slot.id);
    afterNextRender(() => this.revealStudio(), { injector: this.injector });
  }

  private revealStudio(): void {
    const view = this.document.defaultView;
    if (!view) return;
    view.requestAnimationFrame(() => {
      const root = this.host.nativeElement;
      const alvo = root.querySelector<HTMLElement>('.studio-fold .slot-card.open') ?? root.querySelector<HTMLElement>('.studio-fold');
      if (!alvo) return;
      const topo = alvo.getBoundingClientRect().top + view.scrollY - STUDIO_SCROLL_OFFSET;
      view.scrollTo({ top: Math.max(0, topo), behavior: this.motion.reducedMotion() ? 'auto' : 'smooth' });
    });
  }

  onSlotGenerate(slot: MediaSlot): void {
    const link = this.links().find((item) => item.platform === slot.platform);
    if (link) this.openTrailer(link);
    else this.toast.error(this.t('layout.slots.missingLink'));
  }

  closeTrailer(): void {
    if (this.trailerBusy()) return;
    this.trailerLink.set(null);
  }

  async generateTrailer(notes: string, mode: 'standard' | 'hype' = 'standard'): Promise<void> {
    const link = this.trailerLink();
    if (!link) return;
    this.trailerBusy.set(true);
    this.trailerError.set(null);
    try {
      const updated = await this.linksApi.generateTrailer(link.id, notes || undefined, mode);
      this.links.update((list) => list.map((l) => (l.id === updated.id ? updated : l)));
      this.trailerLink.set(updated);
      this.toast.success(
        updated.trailer?.source === 'claude'
          ? this.t(mode === 'hype' ? 'dashboard.trailer.generatedAi' : 'dashboard.trailer.generatedClaude')
          : this.t('dashboard.trailer.generated'),
      );
    } catch (error) {
      this.trailerError.set(this.errors.message(error, 'dashboard.trailer.error'));
    } finally {
      this.trailerBusy.set(false);
    }
  }

  async removeTrailer(): Promise<void> {
    const link = this.trailerLink();
    if (!link) return;
    this.trailerBusy.set(true);
    try {
      const updated = await this.linksApi.removeTrailer(link.id);
      this.links.update((list) => list.map((l) => (l.id === updated.id ? updated : l)));
      this.trailerLink.set(updated);
      this.toast.show(this.t('dashboard.trailer.removed'));
    } catch (error) {
      this.trailerError.set(this.errors.message(error));
    } finally {
      this.trailerBusy.set(false);
    }
  }

  private scheduleLayoutSave(): void {
    if (this.layoutTimer) clearTimeout(this.layoutTimer);
    this.layoutTimer = setTimeout(() => void this.saveLayout(), 600);
  }

  private async saveLayout(): Promise<void> {
    const items = this.links().map((l) => ({ id: l.id, tileSize: l.tileSize }));
    if (items.length === 0) return;
    try {
      const saved = await this.linksApi.updateLayout(items);
      this.links.set(saved);
    } catch (error) {
      this.toast.error(this.errors.message(error, 'dashboard.toast.layoutError'));
    }
  }

  labelFor(link: Link): string {
    return link.label?.trim() || this.platformText.name(link.platform);
  }

  handleFor(link: Link): string {
    return displayHandle(link.platform, link.handle, link.url);
  }
}
