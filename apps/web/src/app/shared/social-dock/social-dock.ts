import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Platform } from '../../core/api/api.types';
import { I18nService } from '../../core/i18n/i18n.service';
import { PlatformTextService } from '../../core/platforms/platform-text';
import { PLATFORM_LIST, platformMeta, type PlatformMeta } from '../../core/platforms/platforms';
import type { IconStyle } from '../../core/layout/page-layout';
import type { SavedSocialIcon } from '../../core/api/api.types';
import { SocialIconsService } from '../../core/api/social-icons.service';
import { ApiErrorService } from '../../core/api/api-errors';
import { ToastService } from '../toast/toast';
import { placeAbove } from '../motion/anchor-pop';
import { PlatformIcon } from '../platform-icon/platform-icon';

const POP_W = 272;
const POP_H = 240;
const MAX_ICONS = 6;

interface IconDraft {
  id: string | null;
  platform: Platform;
  handle: string;
  url: string;
}

@Component({
  selector: 'app-social-dock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, PlatformIcon],
  template: `
    <nav class="dock-row" [attr.aria-label]="t('layout.icons.aria')">
      @for (item of items(); track item.id) {
        <span class="dock-cell">
          <button
            type="button"
            class="dock-icon"
            [style.background]="icons().background"
            [style.border-radius]="radius()"
            [class.outlined]="icons().outline"
            [style.--dock-fill]="icons().fill"
            [attr.aria-label]="platformText.name(item.platform)"
            (click)="editIcon(item, $event)"
          >
            <app-platform-icon [platform]="item.platform" [size]="26" [bg]="'transparent'" [fill]="icons().fill" />
          </button>
          <button
            type="button"
            class="dock-drop"
            [attr.aria-label]="t('layout.icons.remove', { network: platformText.name(item.platform) })"
            (click)="removeIcon(item.id)"
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" /></svg>
          </button>
        </span>
      }

      @if (items().length < maxIcons) {
        <button
          type="button"
          class="dock-add"
          [class.open]="open()"
          [class.splash]="splash()"
          [disabled]="busy()"
          [attr.aria-expanded]="open()"
          [attr.aria-label]="t(open() ? 'common.close' : 'layout.icons.add')"
          [title]="t(open() ? 'common.close' : 'layout.icons.add')"
          (animationend)="onAddSettled()"
          (click)="togglePicker($event)"
        >
          <span class="dock-add-mark" aria-hidden="true">
            <span class="bar"></span>
            <span class="bar"></span>
          </span>
        </button>
      }
    </nav>

    <div
      class="dock-pop liquid-glass rich"
      #pop
      popover="auto"
      role="dialog"
      [attr.aria-label]="t('layout.icons.pick')"
      [style.--pop-x.px]="popX()"
      [style.--pop-y.px]="popY()"
      [class.above]="popAbove()"
      (toggle)="onPopToggle($event)"
    >
      @if (draft(); as current) {
        <div class="pop-form">
          <div class="pop-net-head">
            <app-platform-icon [platform]="current.platform" [size]="34" />
            <div class="pop-net-text">
              <strong>{{ platformText.name(current.platform) }}</strong>
              <span class="note">{{ t(wantsHandle() ? 'layout.icons.handleHint' : 'layout.icons.urlHint') }}</span>
            </div>
          </div>

          @if (wantsHandle()) {
            <div class="field">
              <label for="dock-handle">{{ t(current.platform === 'EMAIL' ? 'layout.icons.email' : 'layout.icons.handle') }}</label>
              <div class="prefixed">
                @if (handlePrefix(); as prefix) {
                  <span class="prefix">{{ prefix }}</span>
                }
                <input
                  id="dock-handle"
                  [type]="current.platform === 'EMAIL' ? 'email' : 'text'"
                  [attr.inputmode]="current.platform === 'EMAIL' ? 'email' : 'text'"
                  autocomplete="off"
                  autocapitalize="none"
                  spellcheck="false"
                  [placeholder]="t(current.platform === 'EMAIL' ? 'layout.icons.emailPlaceholder' : 'layout.icons.handlePlaceholder')"
                  [ngModel]="current.handle"
                  (ngModelChange)="setHandle($event)"
                />
              </div>
            </div>
          } @else {
            <div class="field">
              <label for="dock-url">{{ t('layout.icons.url') }}</label>
              <input
                id="dock-url"
                type="url"
                inputmode="url"
                autocomplete="off"
                spellcheck="false"
                [placeholder]="placeholderFor(current.platform)"
                [ngModel]="current.url"
                (ngModelChange)="setUrl($event)"
              />
            </div>
          }

          <div class="pop-actions">
            <button type="button" class="chip ghost" (click)="cancelDraft()">{{ t('common.cancel') }}</button>
            <button type="button" class="chip" [disabled]="!ready()" (click)="commitDraft()">{{ t('common.add') }}</button>
          </div>
        </div>
      } @else {
        <div class="pop-rail" role="listbox" [attr.aria-label]="t('layout.icons.pick')">
          @for (platform of platforms; track platform.key) {
            <button
              type="button"
              class="pop-net"
              role="option"
              [attr.aria-selected]="false"
              [title]="platformText.name(platform.key)"
              [attr.aria-label]="platformText.name(platform.key)"
              (click)="startDraft(platform.key)"
            >
              <app-platform-icon [platform]="platform.key" [size]="38" />
            </button>
          }
        </div>

        <div class="pop-colors">
          <label class="color-chip">
            <span class="dot" [style.background]="icons().background"></span>
            <span>{{ t('layout.icons.bg') }}</span>
            <input type="color" [value]="bgHex()" (input)="patch({ background: upper($any($event.target).value) })" />
          </label>
          <label class="color-chip">
            <span class="dot" [style.background]="icons().fill"></span>
            <span>{{ t('layout.icons.fill') }}</span>
            <input type="color" [value]="fillHex()" (input)="patch({ fill: upper($any($event.target).value) })" />
          </label>
        </div>
      }
    </div>
  `,
  styleUrl: './social-dock.scss',
})
export class SocialDock {
  readonly icons = input.required<IconStyle>();
  readonly items = input<SavedSocialIcon[]>([]);
  readonly iconsChange = output<Partial<IconStyle>>();
  readonly itemsChange = output<SavedSocialIcon[]>();

  private readonly document = inject(DOCUMENT);
  private readonly api = inject(SocialIconsService);
  private readonly errors = inject(ApiErrorService);
  private readonly toast = inject(ToastService);
  private readonly popRef = viewChild<ElementRef<HTMLElement>>('pop');
  private readonly destroyRef = inject(DestroyRef);
  readonly platformText = inject(PlatformTextService);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly platforms = PLATFORM_LIST;
  readonly maxIcons = MAX_ICONS;

  readonly draft = signal<IconDraft | null>(null);
  readonly busy = signal(false);
  readonly open = signal(false);
  readonly splash = signal(false);
  readonly popX = signal(0);
  readonly popY = signal(0);
  readonly popAbove = signal(false);
  private anchorEl: HTMLElement | null = null;
  private watching = false;
  private sizeWatcher: ResizeObserver | null = null;
  private readonly onViewportChange = (): void => this.placePop();
  private readonly onScroll = (): void => this.placePop(true);

  constructor() {
    this.destroyRef.onDestroy(() => this.unwatchViewport());
  }

  readonly draftMeta = computed<PlatformMeta>(() => platformMeta(this.draft()?.platform ?? 'CUSTOM'));
  readonly wantsHandle = computed(() => {
    const meta = this.draftMeta();
    if (!meta.acceptsHandle) return false;
    return meta.key === 'EMAIL' || Boolean(meta.urlTemplate?.includes('{handle}'));
  });
  readonly handlePrefix = computed(() => {
    const meta = this.draftMeta();
    if (meta.key === 'EMAIL') return '';
    const template = meta.urlTemplate;
    if (!template || !template.includes('{handle}')) return meta.prefix;
    const head = template.split('{handle}')[0] ?? '';
    return head.replace(/^https?:\/\//i, '').replace(/^www\./i, '') || meta.prefix;
  });
  readonly ready = computed(() => {
    const draft = this.draft();
    if (!draft) return false;
    return this.wantsHandle() ? draft.handle.trim().length > 0 : draft.url.trim().length > 0;
  });
  readonly radius = computed(() => {
    const shape = this.icons().shape;
    if (shape === 'ROUND') return '999px';
    return shape === 'SQUARE' ? '8px' : '30%';
  });
  readonly bgHex = computed(() => {
    const value = this.icons().background;
    return /^#[0-9a-f]{6}$/i.test(value) ? value : '#FFFFFF';
  });
  readonly fillHex = computed(() => {
    const value = this.icons().fill;
    return /^#[0-9a-f]{6}$/i.test(value) ? value : '#FFFFFF';
  });

  upper(value: string): string {
    return value.toUpperCase();
  }

  patch(part: Partial<IconStyle>): void {
    this.iconsChange.emit(part);
  }

  placeholderFor(platform: Platform): string {
    return platformMeta(platform).urlTemplate?.replace('{handle}', 'usuario') ?? 'https://';
  }

  onAddSettled(): void {
    this.splash.set(false);
    if (this.open()) this.placePop();
  }

  togglePicker(event: MouseEvent): void {
    this.splash.set(false);
    this.document.defaultView?.requestAnimationFrame(() => this.splash.set(true));
    if (this.open()) {
      this.closePop();
      return;
    }
    this.draft.set(null);
    this.anchorPop(event);
    this.showPop();
  }

  editIcon(item: SavedSocialIcon, event: MouseEvent): void {
    this.draft.set({ id: item.id, platform: item.platform, handle: this.handleFromUrl(item.platform, item.url), url: item.url });
    this.anchorPop(event);
    this.showPop();
  }

  startDraft(platform: Platform): void {
    this.draft.set({ id: null, platform, handle: '', url: '' });
    this.document.defaultView?.requestAnimationFrame(() => this.placePop());
  }

  setHandle(handle: string): void {
    this.draft.update((draft) => (draft ? { ...draft, handle } : draft));
  }

  setUrl(url: string): void {
    this.draft.update((draft) => (draft ? { ...draft, url } : draft));
  }

  cancelDraft(): void {
    if (this.draft()?.id === null) {
      this.draft.set(null);
      this.document.defaultView?.requestAnimationFrame(() => this.placePop());
      return;
    }
    this.closePop();
  }

  async commitDraft(): Promise<void> {
    const draft = this.draft();
    if (!draft || !this.ready() || this.busy()) return;
    const url = this.wantsHandle() ? this.buildUrl(draft.platform, draft.handle) : draft.url.trim();
    if (!draft.id && this.items().length >= this.maxIcons) return;
    this.busy.set(true);
    try {
      const list = draft.id
        ? await this.api.update(draft.id, { platform: draft.platform, url })
        : await this.api.create({ platform: draft.platform, url });
      this.itemsChange.emit(list);
      this.closePop();
    } catch (error) {
      this.toast.error(this.errors.message(error, 'layout.icons.saveError'));
    } finally {
      this.busy.set(false);
    }
  }

  async removeIcon(id: string): Promise<void> {
    if (this.busy()) return;
    this.closePop();
    this.busy.set(true);
    try {
      this.itemsChange.emit(await this.api.remove(id));
    } catch (error) {
      this.toast.error(this.errors.message(error, 'layout.icons.saveError'));
    } finally {
      this.busy.set(false);
    }
  }

  closePop(): void {
    this.draft.set(null);
    this.open.set(false);
    this.unwatchViewport();
    const pop = this.popRef()?.nativeElement;
    try {
      if (pop?.matches(':popover-open')) pop.hidePopover();
    } catch {
      return;
    }
  }

  onPopToggle(event: Event): void {
    const opened = (event as ToggleEvent).newState === 'open';
    this.open.set(opened);
    if (opened) {
      this.placePop();
      return;
    }
    this.draft.set(null);
    this.unwatchViewport();
  }

  private buildUrl(platform: Platform, handle: string): string {
    const meta = platformMeta(platform);
    const clean = handle.trim().replace(/^@+/, '').replace(/^\/+/, '');
    if (platform === 'EMAIL') return `mailto:${clean}`;
    if (!meta.urlTemplate) return clean;
    return meta.urlTemplate.replace('{handle}', clean);
  }

  private handleFromUrl(platform: Platform, url: string): string {
    if (platform === 'EMAIL') return url.replace(/^mailto:/i, '');
    const template = platformMeta(platform).urlTemplate;
    if (!template || !template.includes('{handle}') || !url.trim()) return '';
    const [head, tail] = template.split('{handle}');
    const bare = url.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '');
    const headBare = (head ?? '').replace(/^https?:\/\//i, '').replace(/^www\./i, '');
    if (headBare && !bare.toLowerCase().startsWith(headBare.toLowerCase())) return '';
    let value = bare.slice(headBare.length);
    if (tail && value.toLowerCase().endsWith(tail.toLowerCase())) value = value.slice(0, value.length - tail.length);
    return value.replace(/^@/, '').replace(/^\/+/, '').replace(/\/+$/, '');
  }

  private anchorPop(event: MouseEvent): void {
    const target = event.currentTarget as HTMLElement | null;
    if (!target) return;
    this.anchorEl = target;
    this.placePop();
  }

  private placePop(keepSide = false): void {
    const anchorEl = this.anchorEl;
    const view = this.document.defaultView;
    if (!anchorEl || !anchorEl.isConnected || !view) return;
    const pop = this.popRef()?.nativeElement;
    const width = Math.min(pop?.offsetWidth || POP_W, Math.max(0, view.innerWidth - 24));
    const height = pop?.offsetHeight || POP_H;
    const lado = keepSide ? this.popAbove() : undefined;
    const lugar = placeAbove(anchorEl.getBoundingClientRect(), width, height, view.innerWidth, view.innerHeight, lado);
    this.popAbove.set(lugar.above);
    this.popX.set(lugar.x + Math.round(view.scrollX || 0));
    this.popY.set(lugar.y + Math.round(view.scrollY || 0));
  }

  private showPop(): void {
    const pop = this.popRef()?.nativeElement;
    this.watchViewport();
    try {
      if (pop && !pop.matches(':popover-open')) pop.showPopover();
    } catch {
      return;
    }
    this.document.defaultView?.requestAnimationFrame(() => this.placePop());
  }

  private watchViewport(): void {
    const view = this.document.defaultView;
    if (this.watching || !view) return;
    this.watching = true;
    view.addEventListener('resize', this.onViewportChange);
    this.document.addEventListener('scroll', this.onScroll, { capture: true, passive: true });
    const pop = this.popRef()?.nativeElement;
    if (pop && typeof view.ResizeObserver === 'function') {
      this.sizeWatcher = new view.ResizeObserver(this.onViewportChange);
      this.sizeWatcher.observe(pop);
    }
  }

  private unwatchViewport(): void {
    if (!this.watching) return;
    this.watching = false;
    const view = this.document.defaultView;
    view?.removeEventListener('resize', this.onViewportChange);
    this.document.removeEventListener('scroll', this.onScroll, { capture: true });
    this.sizeWatcher?.disconnect();
    this.sizeWatcher = null;
  }
}
