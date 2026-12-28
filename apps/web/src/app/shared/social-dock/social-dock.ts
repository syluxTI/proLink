import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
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
import { POP_GAP, POP_MARGIN, pickSide, shiftX } from '../motion/anchor-pop';
import { PlatformIcon } from '../platform-icon/platform-icon';

const POP_W = 272;
const POP_H = 170;
const MAX_ICONS = 6;
const ADD_ANCHOR = '+';

interface IconDraft {
  id: string | null;
  platform: Platform;
  handle: string;
  url: string;
}

@Component({
  selector: 'app-social-dock',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, NgTemplateOutlet, PlatformIcon],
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
            aria-haspopup="dialog"
            [attr.aria-expanded]="anchorId() === item.id"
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
          @if (open() && anchorId() === item.id) {
            <ng-container [ngTemplateOutlet]="popTpl" />
          }
        </span>
      }

      @if (items().length < maxIcons) {
        <span class="dock-cell">
          <button
            type="button"
            class="dock-add"
            [class.open]="open()"
            [class.splash]="splash()"
            [disabled]="busy()"
            aria-haspopup="dialog"
            [attr.aria-expanded]="open()"
            [attr.aria-controls]="open() ? 'dock-pop' : null"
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
          @if (open() && anchorId() === addAnchor) {
            <ng-container [ngTemplateOutlet]="popTpl" />
          }
        </span>
      }
    </nav>

    <ng-template #popTpl>
      <div
        class="dock-pop liquid-glass rich"
        #pop
        id="dock-pop"
        role="dialog"
        [attr.aria-label]="t('layout.icons.pick')"
        [class.above]="popAbove()"
        [style.--pop-shift.px]="popShift()"
        [style.--pop-max-w.px]="popMaxW()"
        [style.--pop-max-h.px]="popMaxH()"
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
    </ng-template>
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
  readonly platformText = inject(PlatformTextService);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly platforms = PLATFORM_LIST;
  readonly maxIcons = MAX_ICONS;
  readonly addAnchor = ADD_ANCHOR;

  readonly draft = signal<IconDraft | null>(null);
  readonly busy = signal(false);
  readonly anchorId = signal<string | null>(null);
  readonly open = computed(() => {
    const anchor = this.anchorId();
    if (anchor === null) return false;
    if (anchor === ADD_ANCHOR) return this.items().length < MAX_ICONS;
    return this.items().some((item) => item.id === anchor);
  });
  readonly splash = signal(false);
  readonly popAbove = signal(false);
  readonly popShift = signal(0);
  readonly popMaxW = signal<number | null>(null);
  readonly popMaxH = signal<number | null>(null);
  private anchorEl: HTMLElement | null = null;

  constructor() {
    effect((onCleanup) => {
      const pop = this.popRef()?.nativeElement;
      const view = this.document.defaultView;
      if (!pop || !view) return;
      let medido = false;
      const onResize = (): void => this.placePop();
      const onSize = (): void => {
        this.placePop(medido);
        medido = true;
      };
      view.addEventListener('resize', onResize);
      const watcher = typeof view.ResizeObserver === 'function' ? new view.ResizeObserver(onSize) : null;
      watcher?.observe(pop);
      onCleanup(() => {
        view.removeEventListener('resize', onResize);
        watcher?.disconnect();
      });
    });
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
  }

  togglePicker(event: MouseEvent): void {
    this.splash.set(false);
    this.document.defaultView?.requestAnimationFrame(() => this.splash.set(true));
    if (this.open()) {
      this.closePop();
      return;
    }
    this.draft.set(null);
    this.openAt(ADD_ANCHOR, event);
  }

  editIcon(item: SavedSocialIcon, event: MouseEvent): void {
    if (this.open() && this.anchorId() === item.id) {
      this.closePop();
      return;
    }
    this.draft.set({ id: item.id, platform: item.platform, handle: this.handleFromUrl(item.platform, item.url), url: item.url });
    this.openAt(item.id, event);
  }

  startDraft(platform: Platform): void {
    this.draft.set({ id: null, platform, handle: '', url: '' });
  }

  setHandle(handle: string): void {
    this.draft.update((draft) => (draft ? { ...draft, handle } : draft));
  }

  setUrl(url: string): void {
    this.draft.update((draft) => (draft ? { ...draft, url } : draft));
  }

  cancelDraft(): void {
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
    if (this.anchorId() === ADD_ANCHOR) this.draft.set(null);
    else this.closePop();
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
    this.anchorId.set(null);
    this.anchorEl = null;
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

  private openAt(anchor: string, event: MouseEvent): void {
    this.anchorEl = event.currentTarget as HTMLElement | null;
    this.anchorId.set(anchor);
    this.placePop();
  }

  private placePop(keepSide = false): void {
    const anchorEl = this.anchorEl;
    const view = this.document.defaultView;
    if (!anchorEl || !anchorEl.isConnected || !view) return;
    const pop = this.popRef()?.nativeElement;
    const box = anchorEl.getBoundingClientRect();
    let left = 0;
    let right = view.innerWidth;
    let top = -Infinity;
    let bottom = Infinity;
    for (let node = anchorEl.parentElement; node && node !== this.document.body && node !== this.document.documentElement; node = node.parentElement) {
      const style = view.getComputedStyle(node);
      const clipsX = Boolean(style.overflowX) && style.overflowX !== 'visible';
      const clipsY = Boolean(style.overflowY) && style.overflowY !== 'visible';
      if (!clipsX && !clipsY) continue;
      const rect = node.getBoundingClientRect();
      if (clipsX) {
        left = Math.max(left, rect.left);
        right = Math.min(right, rect.right);
      }
      if (clipsY) {
        top = Math.max(top, rect.top);
        bottom = Math.min(bottom, rect.bottom);
      }
    }

    const room = Math.max(0, right - left - POP_MARGIN * 2);
    const width = Math.min(POP_W, room);
    this.popMaxW.set(room < POP_W ? Math.floor(room) : null);
    this.popShift.set(shiftX(box.left + box.width / 2, width, left, right));

    const height = (pop ? Math.max(pop.offsetHeight, pop.scrollHeight) : 0) || POP_H;
    const reserve = POP_GAP + POP_MARGIN;
    const recorte = { above: box.top - top - reserve, below: bottom - box.bottom - reserve };
    const visivel = {
      above: box.top - Math.max(top, 0) - reserve,
      below: Math.min(bottom, view.innerHeight) - box.bottom - reserve,
    };
    const above = pickSide(height, visivel, recorte, keepSide ? this.popAbove() : undefined);
    const limite = above ? recorte.above : recorte.below;
    this.popAbove.set(above);
    this.popMaxH.set(limite < height ? Math.max(96, Math.floor(limite)) : null);
  }
}
