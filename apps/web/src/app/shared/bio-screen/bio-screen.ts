import { CdkDrag, CdkDropList, type CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, inject, input, output, signal, untracked } from '@angular/core';
import { animate, spring, stagger, utils } from 'animejs';
import type { PublicLink, SavedSocialIcon, Theme } from '../../core/api/api.types';
import { slotHasMedia, type MediaSlot, type PageLayout } from '../../core/layout/page-layout';
import type { PageBackground } from '../../core/api/trailer.types';
import { BioBackground } from '../bio-background/bio-background';
import { BrandTitle } from '../brand-title/brand-title';
import { SocialDock } from '../social-dock/social-dock';
import { AvatarMenu, type AvatarAction } from '../avatar-actions/avatar-actions';
import { I18nService } from '../../core/i18n/i18n.service';
import { MotionService } from '../../core/motion/motion';
import { PlatformTextService } from '../../core/platforms/platform-text';
import { displayHandle, platformMeta } from '../../core/platforms/platforms';
import { MiniScreen } from '../mini-screen/mini-screen';
import { PlatformIcon } from '../platform-icon/platform-icon';

export interface BioData {
  username: string;
  displayName: string;
  headline: string | null;
  bio: string | null;
  avatarUrl: string | null;
  theme: Theme;
  accentColor: string;
  background?: PageBackground | null;
  layout?: PageLayout | null;
  links: PublicLink[];
  socialIcons?: SavedSocialIcon[];
}

@Component({
  selector: 'app-bio-screen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PlatformIcon, MiniScreen, CdkDropList, CdkDrag, BioBackground, BrandTitle, SocialDock, AvatarMenu],
  host: {
    '[class.editing]': 'editable()',
    '[class.bare]': 'bare()',
    '[class.locked]': 'lockScroll()',
    '[style.--accent]': 'data().accentColor',
    '(keydown.escape)': 'close()',
  },
  template: `
    @if (data().background) {
      <app-bio-background class="screen-bg" [background]="data().background" [accent]="data().accentColor" [interactive]="false" />
    }
    <div class="statusbar" aria-hidden="true">
      <span class="time">{{ time() }}</span>
      <span class="indicators">
        <span class="bars"><i></i><i></i><i></i><i></i></span>
        <span class="battery"><i></i></span>
      </span>
    </div>

    <div class="home" [class.pushed]="opened() !== null" [attr.aria-hidden]="opened() !== null">
      @if (heroImage(); as hero) {
        <div
          class="hero-png"
          [style.--hero-scale]="layout()!.hero.scale"
          [style.--hero-x.%]="layout()!.hero.offsetX"
          [style.--hero-y.%]="layout()!.hero.offsetY"
          [style.--hero-shadow]="layout()!.hero.shadow"
        >
          <img [src]="hero" [alt]="data().displayName" referrerpolicy="no-referrer" />
        </div>
      }

      <header class="profile" [class.under-hero]="heroImage() !== null">
        @if (heroImage() === null) {
          @if (editable()) {
            <div class="avatar-wrap">
              <button
                type="button"
                class="avatar-btn"
                [attr.aria-expanded]="avatarMenuOpen()"
                [attr.aria-label]="i18n.t('account.avatar.aria')"
                (click)="avatarMenuOpen.set(!avatarMenuOpen())"
              >
                @if (data().avatarUrl; as avatar) {
                  <img class="avatar" [src]="avatar" alt="" referrerpolicy="no-referrer" loading="lazy" />
                } @else {
                  <span class="avatar placeholder" aria-hidden="true">{{ initials() }}</span>
                }
              </button>
              @if (avatarMenuOpen()) {
                <app-avatar-menu (view)="pickAvatarAction('view')" (edit)="pickAvatarAction('edit')" (dismiss)="avatarMenuOpen.set(false)" />
              }
            </div>
          } @else if (data().avatarUrl; as avatar) {
            <img class="avatar" [src]="avatar" [alt]="data().displayName" referrerpolicy="no-referrer" loading="lazy" />
          } @else {
            <div class="avatar placeholder">{{ initials() }}</div>
          }
        }
        <div class="who">
          @if (brandText(); as brand) {
            <app-brand-title
              class="brand"
              [text]="brand"
              [presetId]="layout()!.title.preset"
              [color]="layout()!.title.color"
              [accent]="layout()!.title.accent"
              [base]="heroImage() ? 34 : 28"
            />
          } @else {
            <h1 class="name">{{ data().displayName || i18n.t('bio.yourName') }}</h1>
          }
          @if (data().headline) {
            <p class="headline">{{ data().headline }}</p>
          }
        </div>
      </header>
      @if (data().bio) {
        <p class="bio">{{ data().bio }}</p>
      }

      @if (visibleSlots().length > 0) {
        <div class="slots">
          @for (slot of visibleSlots(); track slot.id) {
            <button
              type="button"
              class="slot"
              [class.filled]="slotLink(slot) !== null || slot.mediaUrl !== null"
              (click)="slotPick.emit(slot)"
              [attr.aria-label]="i18n.t('layout.slot.aria')"
            >
              @if (slot.mediaUrl; as media) {
                @if (slot.source === 'VIDEO') {
                  <video [src]="media" autoplay muted loop playsinline></video>
                } @else {
                  <img [src]="media" alt="" referrerpolicy="no-referrer" />
                }
              } @else if (slotLink(slot); as link) {
                <app-mini-screen [link]="link" [playing]="!editable() && opened() === null" />
              } @else {
                <span class="slot-empty">
                  <span class="spark" aria-hidden="true">✦</span>
                  <span class="slot-text">{{ i18n.t('layout.slot.empty') }}</span>
                </span>
              }
              @if (slot.platform; as platform) {
                <span class="slot-tag">
                  <app-platform-icon [platform]="platform" [size]="22" [bg]="icons().background" [fill]="icons().fill" [radius]="iconRadius()" />
                </span>
              }
            </button>
          }
        </div>
      }

      @if (data().links.length > 0 || editable()) {
        <div
          class="gallery"
          cdkDropList
          cdkDropListOrientation="mixed"
          [cdkDropListDisabled]="!editable()"
          (cdkDropListDropped)="drop($event)"
          role="list"
        >
          @for (link of data().links; track link.id) {
            <div
              class="tile"
              [class]="'tile size-' + link.tileSize"
              cdkDrag
              [cdkDragDisabled]="!editable()"
              [cdkDragStartDelay]="dragDelay"
              [attr.data-id]="link.id"
              role="listitem"
              [style.animation-delay.ms]="($index % 3) * -140"
            >
              <button type="button" class="tile-btn" (click)="open(link, $event)" [attr.aria-label]="i18n.t(editable() ? 'bio.editAria' : 'bio.openAria', { label: labelFor(link) })">
                <app-mini-screen [link]="link" [playing]="!editable() && opened() === null" />
              </button>
              @if (editable()) {
                <button type="button" class="badge remove" (click)="remove.emit(link)" [attr.aria-label]="i18n.t('common.remove')">
                  <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>
                </button>
                <button type="button" class="badge size" (click)="cycleSize.emit(link)" [attr.aria-label]="i18n.t('bio.resizeAria')">
                  <svg viewBox="0 0 24 24"><path d="M9 5H5v4m10-4h4v4M9 19H5v-4m10 4h4v-4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                </button>
                <button type="button" class="badge magic" [class.has]="link.trailer" (click)="trailerRequest.emit(link)" [attr.aria-label]="i18n.t('bio.trailerAria')">
                  <svg viewBox="0 0 24 24"><path d="M12 3l1.8 4.6L18.5 9.4l-4.7 1.8L12 16l-1.8-4.8L5.5 9.4l4.7-1.8L12 3zm6.5 10l.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9.9-2.3z" fill="currentColor"/></svg>
                </button>
              }
            </div>
          }
          @if (editable()) {
            <button type="button" class="tile add size-S" (click)="add.emit()" [attr.aria-label]="i18n.t('bio.addNetwork')">
              <span>+</span>
              <small>{{ i18n.t('common.add') }}</small>
            </button>
          }
        </div>
      } @else {
        <div class="empty">
          <div class="empty-grid" aria-hidden="true">
            @for (i of [0, 1, 2, 3]; track i) {
              <span></span>
            }
          </div>
          <p>{{ i18n.t('bio.emptyLinks') }}</p>
        </div>
      }

      @if (editable()) {
        <app-social-dock [icons]="icons()" [items]="savedIcons()" (iconsChange)="patchIcons($event)" (itemsChange)="iconsSaved.emit($event)" />
      } @else if (savedIcons().length > 0) {
        <nav class="social-row" [attr.aria-label]="i18n.t('layout.icons.aria')">
          @for (item of savedIcons(); track item.id) {
            <a
              class="social"
              [href]="item.url || '#'"
              target="_blank"
              rel="noopener noreferrer nofollow"
              [style.background]="icons().background"
              [style.border-radius]="iconRadius()"
              [class.outlined]="icons().outline"
              [style.--social-fill]="icons().fill"
              [attr.aria-label]="platformText.name(item.platform)"
            >
              <app-platform-icon [platform]="item.platform" [size]="30" [bg]="'transparent'" [fill]="icons().fill" />
            </a>
          }
        </nav>
      } @else if (socialLinks().length > 0) {
        <nav class="social-row" [attr.aria-label]="i18n.t('layout.icons.aria')">
          @for (link of socialLinks(); track link.id) {
            <button
              type="button"
              class="social"
              [style.background]="icons().background"
              [style.border-radius]="iconRadius()"
              [class.outlined]="icons().outline"
              [style.--social-fill]="icons().fill"
              (click)="open(link, $event)"
              [attr.aria-label]="labelFor(link)"
            >
              <app-platform-icon [platform]="link.platform" [size]="30" [bg]="'transparent'" [fill]="icons().fill" />
            </button>
          }
        </nav>
      }

      @if (!bare()) {
      <footer class="dock">
        <button type="button" class="dock-btn" (click)="share.emit(); bounce($event)" [attr.aria-label]="i18n.t('bio.shareAria')">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l4 4h-3v8h-2V7H8l4-4zm-7 9h2v7h10v-7h2v9H5v-9z"/></svg>
        </button>
        <span class="dock-handle">{{ '@' + (data().username || 'voce') }}</span>
        <button type="button" class="dock-btn" (click)="copy.emit(); bounce($event)" [attr.aria-label]="i18n.t('bio.copyAria')">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 7V5a2 2 0 012-2h9a2 2 0 012 2v9a2 2 0 01-2 2h-2v-2h2V5h-9v2H8zm-3 2h9a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2v-9a2 2 0 012-2zm0 2v9h9v-9H5z"/></svg>
        </button>
      </footer>
      }
    </div>

    @if (opened(); as link) {
      <section class="app-screen" [style.background]="metaFor(link).gradient" [style.transform-origin]="origin()" aria-live="polite">
        <div class="app-top">
          <button type="button" class="back" (click)="close()">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
            {{ i18n.t('common.home') }}
          </button>
        </div>
        <div class="app-hero">
          @if (link.trailer) {
            <div class="hero-player">
              <app-mini-screen [link]="link" [playing]="true" />
            </div>
          } @else {
            <app-platform-icon class="hero-icon" [platform]="link.platform" [size]="92" />
          }
          <h2 class="hero-title">{{ labelFor(link) }}</h2>
          <p class="handle hero-handle">{{ handleFor(link) }}</p>
        </div>
        <div class="sheet">
          <p class="sheet-title">{{ i18n.t('bio.profileOn', { name: data().displayName, platform: platformText.name(link.platform) }) }}</p>
          <p class="sheet-url">{{ prettyUrl(link.url) }}</p>
          <a class="cta" [href]="link.url" target="_blank" rel="noopener noreferrer nofollow" (click)="linkOpen.emit(link)">
            {{ platformText.cta(link.platform) }}
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </a>
        </div>
        <span class="home-indicator" aria-hidden="true"></span>
      </section>
    }
  `,
  styleUrl: './bio-screen.scss',
})
export class BioScreen {
  readonly data = input.required<BioData>();
  readonly editable = input(false);
  readonly bare = input(false);
  private flipTiles(): void {
    const tiles = this.host.nativeElement.querySelectorAll<HTMLElement>('.tile[data-id]');
    const reduzido = this.motion.reducedMotion();
    tiles.forEach((el) => {
      const id = el.dataset['id'];
      if (!id) return;
      const agora = el.getBoundingClientRect();
      const antes = this.tileRects.get(id);
      this.tileRects.set(id, agora);
      if (reduzido || !antes || agora.width === 0 || agora.height === 0) return;
      const dx = antes.left - agora.left;
      const dy = antes.top - agora.top;
      const sx = antes.width / agora.width;
      const sy = antes.height / agora.height;
      if (Math.abs(dx) < 1.5 && Math.abs(dy) < 1.5 && Math.abs(sx - 1) < 0.02 && Math.abs(sy - 1) < 0.02) return;
      animate(el, {
        translateX: [dx, 0],
        translateY: [dy, 0],
        scaleX: [sx, 1],
        scaleY: [sy, 1],
        duration: 520,
        ease: spring({ stiffness: 190, damping: 24, mass: 1 }),
      });
    });
  }

  private readonly tileRects = new Map<string, DOMRect>();
  private lastTileSizes = '';
  readonly lockScroll = input(false);
  readonly dragDelay = { touch: 180, mouse: 0 };
  readonly linkOpen = output<PublicLink>();
  readonly share = output<void>();
  readonly copy = output<void>();
  readonly reorder = output<PublicLink[]>();
  readonly remove = output<PublicLink>();
  readonly cycleSize = output<PublicLink>();
  readonly trailerRequest = output<PublicLink>();
  readonly edit = output<PublicLink>();
  readonly add = output<void>();
  readonly slotPick = output<MediaSlot>();
  readonly layoutChange = output<PageLayout>();
  readonly iconsSaved = output<SavedSocialIcon[]>();
  readonly avatarAction = output<AvatarAction>();
  readonly avatarMenuOpen = signal(false);

  pickAvatarAction(action: AvatarAction): void {
    this.avatarMenuOpen.set(false);
    this.avatarAction.emit(action);
  }

  readonly opened = signal<PublicLink | null>(null);
  readonly origin = signal('50% 60%');
  readonly time = computed(() => this.i18n.formatTime(this.clock()));
  private readonly clock = signal(new Date());

  readonly layout = computed(() => this.data().layout ?? null);
  readonly heroImage = computed(() => this.layout()?.hero.imageUrl ?? null);
  readonly brandText = computed(() => this.layout()?.title.text?.trim() || null);
  readonly slots = computed<MediaSlot[]>(() => this.layout()?.slots ?? []);
  readonly savedIcons = computed<SavedSocialIcon[]>(() => this.data().socialIcons ?? []);
  readonly visibleSlots = computed<MediaSlot[]>(() => {
    const slots = this.slots();
    if (this.editable()) return slots;
    return slots.filter((slot) => slotHasMedia(slot) || this.slotLink(slot) !== null);
  });
  readonly icons = computed(
    () => this.layout()?.icons ?? { background: 'rgba(255,255,255,0.1)', fill: '#FFFFFF', shape: 'SQUIRCLE' as const, outline: true, items: [] },
  );
  readonly iconRadius = computed(() => {
    const shape = this.icons().shape;
    if (shape === 'ROUND') return '999px';
    return shape === 'SQUARE' ? '8px' : '30%';
  });
  readonly socialLinks = computed(() => (this.layout() ? this.data().links : []));
  patchIcons(part: Partial<PageLayout['icons']>): void {
    const layout = this.layout();
    if (!layout) return;
    this.layoutChange.emit({ ...layout, icons: { ...layout.icons, ...part } });
  }

  slotLink(slot: MediaSlot): PublicLink | null {
    if (slot.source !== 'AI' || !slot.platform) return null;
    return this.data().links.find((link) => link.platform === slot.platform && link.trailer) ?? null;
  }

  readonly initials = computed(() =>
    (this.data().displayName || '?')
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p.charAt(0).toUpperCase())
      .join(''),
  );

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = inject(MotionService);
  readonly i18n = inject(I18nService);
  readonly platformText = inject(PlatformTextService);
  private closing = false;
  private lastLinkIds = '';

  constructor() {
    const tick = setInterval(() => this.clock.set(new Date()), 30_000);
    if (typeof tick === 'object' && 'unref' in tick) (tick as { unref(): void }).unref();

    afterRenderEffect(() => {
      const ids = this.data().links.map((l) => l.id).join('|');
      untracked(() => {
        if (ids === this.lastLinkIds) return;
        const previous = this.lastLinkIds;
        this.lastLinkIds = ids;
        const grew = ids.split('|').filter(Boolean).length > previous.split('|').filter(Boolean).length;
        if (previous === '' || grew) this.animateTiles();
        else utils.set(this.host.nativeElement.querySelectorAll('.tile:not(.add)'), { opacity: 1 });
      });
    });

    afterRenderEffect(() => {
      const link = this.opened();
      untracked(() => {
        if (link) this.animateOpen();
      });
    });

    afterRenderEffect(() => {
      const sizes = this.data().links.map((l) => l.id + ':' + l.tileSize).join('|');
      untracked(() => {
        if (sizes === this.lastTileSizes) {
          this.flipTiles();
          return;
        }
        this.lastTileSizes = sizes;
        this.flipTiles();
      });
    });
  }

  open(link: PublicLink, event?: MouseEvent): void {
    if (this.editable()) {
      this.edit.emit(link);
      return;
    }
    if (this.closing) return;
    const target = (event?.currentTarget as HTMLElement | null) ?? null;
    if (target) {
      const hostRect = this.host.nativeElement.getBoundingClientRect();
      const rect = target.getBoundingClientRect();
      const x = ((rect.left + rect.width / 2 - hostRect.left) / hostRect.width) * 100;
      const y = ((rect.top + rect.height / 2 - hostRect.top) / hostRect.height) * 100;
      this.origin.set(`${x.toFixed(1)}% ${y.toFixed(1)}%`);
    }
    this.opened.set(link);
  }

  close(): void {
    const screen = this.host.nativeElement.querySelector<HTMLElement>('.app-screen');
    if (!this.opened() || this.closing) return;
    if (!screen || this.motion.reducedMotion()) {
      this.opened.set(null);
      return;
    }
    this.closing = true;
    animate(screen, {
      scale: [1, 0.3],
      opacity: [1, 0],
      borderRadius: ['0px', '40px'],
      duration: 320,
      ease: 'inOutQuart',
      onComplete: () => {
        this.closing = false;
        this.opened.set(null);
      },
    });
  }

  drop(event: CdkDragDrop<PublicLink[]>): void {
    if (event.previousIndex === event.currentIndex) return;
    const next = [...this.data().links];
    moveItemInArray(next, event.previousIndex, event.currentIndex);
    this.reorder.emit(next);
  }

  bounce(event: MouseEvent): void {
    if (this.motion.reducedMotion()) return;
    animate(event.currentTarget as HTMLElement, { scale: [1, 0.82, 1.08, 1], duration: 520, ease: 'outElastic(1, .6)' });
  }

  metaFor(link: PublicLink) {
    return platformMeta(link.platform);
  }

  labelFor(link: PublicLink): string {
    return link.label?.trim() || platformMeta(link.platform).name;
  }

  handleFor(link: PublicLink): string {
    return displayHandle(link.platform, link.handle, link.url);
  }

  prettyUrl(url: string): string {
    return url.replace(/^https?:\/\//, '').replace(/^mailto:/, '').replace(/\/$/, '');
  }

  private animateTiles(): void {
    const tiles = this.host.nativeElement.querySelectorAll<HTMLElement>('.tile:not(.add)');
    if (tiles.length === 0) return;
    if (this.motion.reducedMotion()) {
      utils.set(tiles, { opacity: 1, translateY: 0, scale: 1 });
      return;
    }
    utils.set(tiles, { opacity: 0, translateY: 22, scale: 0.86 });
    animate(tiles, {
      opacity: [0, 1],
      translateY: [22, 0],
      scale: [0.86, 1],
      delay: stagger(70, { start: 120 }),
      duration: 800,
      ease: spring({ stiffness: 230, damping: 19 }),
      onComplete: () => utils.set(tiles, { opacity: 1, translateY: 0, scale: 1 }),
    });
  }

  private animateOpen(): void {
    const root = this.host.nativeElement;
    const screen = root.querySelector<HTMLElement>('.app-screen');
    if (!screen) return;
    if (this.motion.reducedMotion()) {
      utils.set(screen, { opacity: 1, scale: 1 });
      return;
    }
    const hero = screen.querySelector('.hero-icon, .hero-player');
    const texts = screen.querySelectorAll('.hero-title, .hero-handle');
    const sheet = screen.querySelector('.sheet');
    const back = screen.querySelector('.back');
    utils.set(screen, { opacity: 0, scale: 0.35, borderRadius: '40px' });
    animate(screen, { opacity: [0, 1], scale: [0.35, 1], borderRadius: ['40px', '0px'], duration: 520, ease: 'outQuint' });
    if (hero) animate(hero, { scale: [0.5, 1], rotate: [-6, 0], opacity: [0, 1], duration: 800, delay: 120, ease: spring({ stiffness: 220, damping: 14 }) });
    if (texts.length) animate(texts, { translateY: [16, 0], opacity: [0, 1], delay: stagger(70, { start: 220 }), duration: 600, ease: 'outCubic' });
    if (sheet) animate(sheet, { translateY: [60, 0], opacity: [0, 1], duration: 700, delay: 180, ease: spring({ stiffness: 200, damping: 20 }) });
    if (back) animate(back, { translateX: [-12, 0], opacity: [0, 1], duration: 500, delay: 250, ease: 'outCubic' });
  }
}


