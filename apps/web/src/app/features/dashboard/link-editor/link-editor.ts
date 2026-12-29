import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, afterRenderEffect, computed, inject, input, output, signal, untracked } from '@angular/core';
import { animate, stagger, utils } from 'animejs';
import { SHEET_MS, closeSheet, openSheet, sheetEase } from '../../../shared/motion/sheet-anim';
import { SheetDrag } from '../../../shared/motion/sheet-drag';
import { MotionService } from '../../../core/motion/motion';
import { ScrollLockService } from '../../../core/motion/scroll-lock';
import { FormsModule } from '@angular/forms';
import type { CreateLinkPayload, Link, Platform } from '../../../core/api/api.types';
import { ApiErrorService } from '../../../core/api/api-errors';
import { LINK_CHECK_DELAY_MS, LinksService, linkCheckState, type LinkCheckState } from '../../../core/api/links.service';
import { UsersService } from '../../../core/api/users.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ToastService } from '../../../shared/toast/toast';
import { I18nService } from '../../../core/i18n/i18n.service';
import { PlatformTextService } from '../../../core/platforms/platform-text';
import { handlePrefix } from '../../../core/platforms/handle-url';
import { PLATFORM_LIST, platformMeta, type PlatformMeta } from '../../../core/platforms/platforms';
import { MAX_VIDEO_SECONDS } from '../../../core/api/uploads.service';
import { PlatformIcon } from '../../../shared/platform-icon/platform-icon';
import { AdultGate } from '../adult-gate/adult-gate';
import { ImagePicker } from '../../../shared/image-picker/image-picker';
import { PremiumGate } from '../../../shared/premium-gate/premium-gate';

const STACK_SCALE = 0.93;
const STACK_LIFT = -14;
const UNSTACK_MS = 280;
const TOUCH_GUARDED = 'input, select, textarea, canvas, [contenteditable="true"], [role="slider"], [popover], app-image-cropper, app-image-picker';

function bareUrl(value: string): string {
  return value.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '');
}

function handleFromUrl(meta: PlatformMeta, url: string): string {
  const template = meta.urlTemplate;
  if (!template || !template.includes('{handle}') || !url.trim()) return '';
  const parts = template.split('{handle}');
  const head = bareUrl(parts[0] ?? '');
  const tail = parts[1] ?? '';
  const bare = bareUrl(url);
  if (head && !bare.toLowerCase().startsWith(head.toLowerCase())) return '';
  let value = bare.slice(head.length);
  if (tail && value.toLowerCase().endsWith(tail.toLowerCase())) value = value.slice(0, value.length - tail.length);
  return value.replace(/^@/, '').replace(/^\/+/, '').replace(/\/+$/, '');
}

export interface LinkEditorResult {
  payload: CreateLinkPayload;
  id: string | null;
  generateTrailer?: boolean;
}

@Component({
  selector: 'app-link-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, AdultGate, PlatformIcon, ImagePicker, PremiumGate],
  host: {
    popover: 'manual',
    '(keydown.escape)': 'closeTop()',
    '(pointerdown)': 'drag.down($event)',
    '(pointermove)': 'drag.move($event)',
    '(pointerup)': 'drag.up($event)',
    '(pointercancel)': 'drag.up($event)',
  },
  template: `
    <div class="scrim" (click)="tapClose()"></div>

    @if (!link()) {
      <div class="layer">
        <div class="sheet picker" [class.stacked]="stacked()" role="dialog" aria-modal="true" [attr.aria-label]="t('linkEditor.aria.add')" [attr.inert]="stacked() ? '' : null">
          <div class="topbar" (pointerdown)="handleDown($event)" (pointermove)="handleMove($event)" (pointerup)="handleUp($event)" (pointercancel)="handleUp($event)">
            <header class="handle">
              <span class="grabber" aria-hidden="true"></span>
            </header>
            <h2>{{ t('linkEditor.chooseTitle') }}</h2>
          </div>
          <div class="platform-grid">
            @for (item of openPlatforms; track item.key) {
              <button type="button" class="platform" (click)="choose(item.key)">
                <app-platform-icon [platform]="item.key" [size]="52" />
                <span>{{ platformText.name(item) }}</span>
              </button>
            }
          </div>

          <div class="adult-head">
            <span class="adult-badge" aria-hidden="true">{{ t('adult.badge') }}</span>
            <div>
              <p class="adult-title">{{ t('adult.section') }}</p>
              <span class="hint">{{ t('adult.sectionHint') }}</span>
            </div>
          </div>
          <div class="platform-grid adult-grid">
            @for (item of adultPlatforms; track item.key) {
              <button type="button" class="platform adult" (click)="choose(item.key)">
                <app-platform-icon [platform]="item.key" [size]="52" />
                <span>{{ platformText.name(item) }}</span>
              </button>
            }
          </div>
        </div>
      </div>
    }

    @if (adultAsk(); as pending) {
      <app-adult-gate
        [platformName]="platformText.name(metaOf(pending))"
        [busy]="adultBusy()"
        (confirm)="acceptAdult()"
        (deny)="refuseAdult()"
      />
    }

    @if (platform(); as current) {
      <div class="layer front">
        <div class="back-scrim" (click)="tapClose()" aria-hidden="true"></div>
        <div class="sheet form-sheet" role="dialog" aria-modal="true" [attr.aria-label]="t(link() ? 'linkEditor.aria.edit' : 'linkEditor.aria.add')">
          <div class="topbar" (pointerdown)="handleDown($event)" (pointermove)="handleMove($event)" (pointerup)="handleUp($event)" (pointercancel)="handleUp($event)">
            <header class="handle">
              <span class="grabber" aria-hidden="true"></span>
            </header>
            <div class="head">
              @if (!link()) {
                <button type="button" class="back" (click)="tapBack()" [attr.aria-label]="t('linkEditor.backToList')">‹</button>
              }
              <app-platform-icon [platform]="current" [size]="44" />
              <div>
                <h2>{{ platformText.name(meta()) }}</h2>
                <p class="muted small">{{ t(link() ? 'linkEditor.subtitleEdit' : 'linkEditor.subtitleNew') }}</p>
              </div>
            </div>
          </div>
          <form (ngSubmit)="submit()" class="form">
            @if (meta().acceptsHandle) {
              <div class="field">
                <label for="le-handle">{{ handleLabel() }}</label>
                <div class="prefixed" [class.checked]="check() === 'ok'" [class.missing]="check() === 'bad'" [class.suspect]="check() === 'suspicious'">
                  @if (livePrefix(); as prefix) {
                    <span class="prefix">{{ prefix }}</span>
                  }
                  <input id="le-handle" name="handle" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" [attr.aria-invalid]="check() === 'bad' || check() === 'suspicious' ? 'true' : null" [ngModel]="handle()" (ngModelChange)="setHandle($event)" [placeholder]="platformText.handlePlaceholder(meta())" />
                  @if (check() === 'ok') {
                    <span class="seal" role="img" [attr.aria-label]="t('layout.slots.checkOk')">✅</span>
                  }
                </div>
                @switch (check()) {
                  @case ('checking') {
                    <span class="hint" aria-live="polite">{{ t('linkEditor.checking') }}</span>
                  }
                  @case ('bad') {
                    <span class="hint missing-note" role="alert">{{ t('linkEditor.checkMissing') }}</span>
                  }
                  @case ('blocked') {
                    <span class="hint missing-note" role="alert">{{ t('linkEditor.checkBlocked') }}</span>
                  }
                  @case ('suspicious') {
                    <span class="suspect-note" role="alert">{{ t('linkEditor.checkSuspect') }}</span>
                  }
                  @default {
                    @if (!verifies()) {
                      <span class="hint">{{ t('linkEditor.noCheck') }}</span>
                    } @else if (platform() !== 'EMAIL') {
                      <span class="hint">{{ t('linkEditor.needCheck') }}</span>
                    }
                  }
                }
              </div>
            } @else {
              <div class="field">
                <label for="le-url">{{ t('linkEditor.url') }}</label>
                <div class="prefixed" [class.checked]="check() === 'ok'" [class.missing]="check() === 'bad'" [class.suspect]="check() === 'suspicious'">
                  <input id="le-url" name="url" type="url" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" [attr.aria-invalid]="check() === 'bad' || check() === 'suspicious' ? 'true' : null" [ngModel]="url()" (ngModelChange)="setUrl($event)" [placeholder]="meta().example" />
                  @if (check() === 'ok') {
                    <span class="seal" role="img" [attr.aria-label]="t('layout.slots.checkOk')">✅</span>
                  }
                </div>
                @switch (check()) {
                  @case ('checking') {
                    <span class="hint" aria-live="polite">{{ t('linkEditor.checking') }}</span>
                  }
                  @case ('bad') {
                    <span class="hint missing-note" role="alert">{{ t('linkEditor.checkMissing') }}</span>
                  }
                  @case ('suspicious') {
                    <span class="suspect-note" role="alert">{{ t('linkEditor.checkSuspect') }}</span>
                  }
                  @default {
                    <span class="hint">{{ t('linkEditor.fullUrlOnly', { example: meta().example }) }}</span>
                  }
                }
              </div>
            }

            <div class="field">
              <label>{{ t('linkEditor.cover') }} <span class="opt">{{ t('common.optional') }}</span></label>
              <app-premium-gate capability="VISUAL_EDITING" style="--gate-offset: 0px">
              <app-image-picker kind="cover" [placeholder]="t('linkEditor.coverPlaceholder')" [allowVideo]="true" [value]="cover()" [muted]="coverMuted()" (valueChange)="cover.set($event)" (mutedChange)="coverMuted.set($event)">
                <button type="button" class="btn btn-sm loopgate-ai" (click)="submit(true)" [disabled]="!canSubmit() || busy()" [title]="t('linkEditor.aiTitle')">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 4.6L18.5 9.4l-4.7 1.8L12 16l-1.8-4.8L5.5 9.4l4.7-1.8L12 3zm6.5 10l.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9.9-2.3z" fill="currentColor"/></svg>
                  {{ t('linkEditor.ai') }}
                </button>
              </app-image-picker>
              </app-premium-gate>
              <span class="hint">{{ t('linkEditor.coverHint', { seconds: maxVideoSeconds }) }}</span>
            </div>

            <div class="field">
              <label for="le-label">{{ t('linkEditor.label') }} <span class="opt">{{ t('common.optional') }}</span></label>
              <input id="le-label" name="label" type="text" maxlength="60" [ngModel]="label()" (ngModelChange)="label.set($event)" [placeholder]="platformText.name(meta())" />
            </div>

            @if (error(); as message) {
              <p class="error-box" role="alert">{{ message }}</p>
            }

            <div class="actions">
              <button type="button" class="btn btn-secondary" (click)="tapDismiss()">{{ t('common.cancel') }}</button>
              <button type="submit" class="btn btn-primary" [disabled]="!canSubmit() || busy()">
                {{ busy() ? t('common.saving') : link() ? t('common.save') : t('common.add') }}
              </button>
            </div>
          </form>
        </div>
      </div>
    }
  `,
  styleUrl: './link-editor.scss',
})
export class LinkEditor {
  private readonly overlayHost = inject<ElementRef<HTMLElement & { showPopover?: () => void }>>(ElementRef);

  private readonly overlayBoot = afterNextRender(() => {
    try {
      this.overlayHost.nativeElement.showPopover?.();
    } catch {
      /* sem popover: segue como overlay fixo */
    }
  });

  readonly link = input<Link | null>(null);
  readonly preset = input<Platform | null>(null);
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly save = output<LinkEditorResult>();
  readonly cancel = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly linksApi = inject(LinksService);
  private readonly users = inject(UsersService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly errors = inject(ApiErrorService);
  private readonly motion = inject(MotionService);
  private readonly scrollLock = inject(ScrollLockService);
  readonly platformText = inject(PlatformTextService);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;
  readonly maxVideoSeconds = MAX_VIDEO_SECONDS;

  readonly platforms = PLATFORM_LIST;
  readonly openPlatforms = PLATFORM_LIST.filter((item) => !item.adult);
  readonly adultPlatforms = PLATFORM_LIST.filter((item) => item.adult === true);
  readonly platform = signal<Platform | null>(null);
  readonly handle = signal('');
  readonly url = signal('');
  readonly check = signal<LinkCheckState>('idle');
  readonly savedHandle = signal('');
  readonly savedUrl = signal('');
  readonly adultAsk = signal<Platform | null>(null);
  readonly adultBusy = signal(false);
  private readonly adultOk = signal(false);
  private readonly adultBoot = afterNextRender(() => {
    if (this.auth.user()?.adult === true) this.adultOk.set(true);
  });
  readonly label = signal('');
  readonly cover = signal<string | null>(null);
  readonly coverMuted = signal(true);

  readonly stacked = computed(() => this.platform() !== null && this.link() === null);
  readonly meta = computed(() => platformMeta(this.platform() ?? 'CUSTOM'));
  readonly handleLabel = computed(() => {
    const platform = this.platform();
    if (platform === 'WHATSAPP') return this.t('linkEditor.handle.phone');
    if (platform === 'EMAIL') return this.t('linkEditor.handle.email');
    return this.t('linkEditor.handle.user');
  });
  readonly typedUrl = computed(() => {
    const text = (this.meta().acceptsHandle ? this.handle() : this.url()).trim();
    if (!text) return null;
    if (/^https?:\/\//i.test(text)) return text;
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+\/.+/i.test(text)) return `https://${text}`;
    return null;
  });

  readonly fullUrlMode = computed(() => !this.meta().acceptsHandle || this.typedUrl() !== null);

  readonly verifies = computed(() => this.meta().verifiable !== false);

  readonly livePrefix = computed(() => {
    if (this.fullUrlMode()) return '';
    const meta = this.meta();
    if (meta.verifiable === false) return handlePrefix(meta.key);
    return meta.prefix;
  });

  readonly filled = computed(() => {
    const platform = this.platform();
    if (!platform) return false;
    if (platform === 'EMAIL') return this.handle().trim().length > 3;
    if (this.meta().acceptsHandle) return this.handle().trim().length > 0 || this.url().trim().length > 0;
    return this.url().trim().length > 0;
  });

  readonly dirty = computed(() => this.handle().trim() !== this.savedHandle() || this.url().trim() !== this.savedUrl());

  readonly canSubmit = computed(() => {
    if (!this.filled()) return false;
    if (!this.dirty()) return true;
    const state = this.check();
    if (state === 'suspicious' || state === 'bad' || state === 'checking') return false;
    if (!this.verifies()) return true;
    if (this.fullUrlMode()) return state !== 'idle' || this.platform() === 'EMAIL';
    return state === 'ok';
  });

  private fechando = false;
  private voltando = false;
  private checkTimer: ReturnType<typeof setTimeout> | null = null;

  setHandle(text: string): void {
    this.handle.set(text);
    this.scheduleCheck();
  }

  setUrl(text: string): void {
    this.url.set(text);
    this.scheduleCheck();
  }

  private checkValue(): string {
    return (this.meta().acceptsHandle ? this.handle() : this.url()).trim();
  }

  private scheduleCheck(): void {
    if (this.checkTimer) clearTimeout(this.checkTimer);
    const platform = this.platform();
    const value = this.checkValue();
    if (!platform || !value) {
      this.check.set('idle');
      return;
    }
    if (!this.verifies() && !this.typedUrl()) {
      this.check.set('idle');
      return;
    }
    this.check.set('checking');
    this.checkTimer = setTimeout(() => void this.runCheck(platform, value), LINK_CHECK_DELAY_MS);
  }

  private async runCheck(platform: Platform, value: string): Promise<void> {
    this.checkTimer = null;
    const typed = this.typedUrl();
    const payload = typed ? { url: typed } : { handle: value };
    try {
      const result = await this.linksApi.check(platform, payload);
      if (this.checkValue() !== value) return;
      this.check.set(linkCheckState(result.status, result.exists));
    } catch {
      if (this.checkValue() !== value) return;
      this.check.set('blocked');
    }
  }

  private dropCheck(): void {
    if (this.checkTimer) clearTimeout(this.checkTimer);
    this.checkTimer = null;
    this.check.set('idle');
  }

  readonly drag = new SheetDrag({
    sheet: () => this.topSheet(),
    scrim: () => (this.stacked() ? null : this.scrimEl()),
    close: () => this.closeTop(),
    reducedMotion: () => this.motion.reducedMotion(),
    anywhere: true,
  });

  private scrimEl(): HTMLElement | null {
    return this.host.nativeElement.querySelector('.scrim');
  }

  private topSheet(): HTMLElement | null {
    const root = this.host.nativeElement;
    return root.querySelector('.sheet.form-sheet') ?? root.querySelector('.sheet.picker');
  }

  private pickerSheet(): HTMLElement | null {
    return this.host.nativeElement.querySelector('.sheet.picker');
  }

  handleDown(event: PointerEvent): void {
    event.stopPropagation();
    this.drag.handleDown(event);
  }

  handleMove(event: PointerEvent): void {
    event.stopPropagation();
    this.drag.move(event);
  }

  handleUp(event: PointerEvent): void {
    event.stopPropagation();
    this.drag.up(event);
  }

  private touchOrigin: { x: number; y: number; free: boolean } | null = null;

  private atScrollTop(target: Element, sheet: HTMLElement): boolean {
    let node: Element | null = target;
    while (node) {
      if (node.scrollTop > 0) return false;
      if (node === sheet) break;
      node = node.parentElement;
    }
    return true;
  }

  touchStart(event: TouchEvent): void {
    const touch = event.touches[0];
    const target = event.target as Element | null;
    if (!touch || event.touches.length > 1 || !target) {
      this.touchOrigin = null;
      return;
    }
    const sheet = this.topSheet();
    const guard = target.closest(TOUCH_GUARDED);
    const guarded = Boolean(guard && sheet && sheet.contains(guard));
    const free = Boolean(sheet && sheet.contains(target) && !guarded && this.atScrollTop(target, sheet));
    this.touchOrigin = { x: touch.clientX, y: touch.clientY, free };
  }

  touchMove(event: TouchEvent): void {
    if (!event.cancelable) return;
    if (this.drag.dragging) {
      event.preventDefault();
      return;
    }
    const origin = this.touchOrigin;
    const touch = event.touches[0];
    if (!origin || !touch) return;
    const dy = touch.clientY - origin.y;
    const dx = touch.clientX - origin.x;
    if (dy <= 0 || dy < Math.abs(dx)) {
      this.touchOrigin = null;
      return;
    }
    if (origin.free) event.preventDefault();
  }

  touchEnd(): void {
    this.touchOrigin = null;
  }

  tapClose(): void {
    if (this.drag.swallowedClick()) return;
    this.closeTop();
  }

  tapDismiss(): void {
    if (this.drag.swallowedClick()) return;
    this.dismiss();
  }

  tapBack(): void {
    if (this.drag.swallowedClick()) return;
    this.backToList();
  }

  closeTop(): void {
    if (this.stacked()) {
      this.backToList();
      return;
    }
    this.dismiss();
  }

  dismiss(): void {
    if (this.fechando) return;
    this.fechando = true;
    const scrim = this.scrimEl();
    const sheet = this.topSheet();
    const done = (): void => this.cancel.emit();
    if (this.motion.reducedMotion()) {
      done();
      return;
    }
    const picker = this.pickerSheet();
    if (picker && picker !== sheet) animate(picker, { opacity: 0, duration: SHEET_MS * 0.6, ease: 'inQuad' });
    closeSheet(scrim, sheet, done);
  }

  backToList(): void {
    if (this.voltando || !this.stacked()) return;
    const form = this.host.nativeElement.querySelector('.sheet.form-sheet');
    const picker = this.pickerSheet();
    const clear = (): void => {
      this.platform.set(null);
      this.dropCheck();
      this.voltando = false;
    };
    if (this.motion.reducedMotion() || !form) {
      clear();
      return;
    }
    this.voltando = true;
    if (picker) animate(picker, { scale: 1, translateY: 0, duration: UNSTACK_MS, ease: 'outCubic' });
    closeSheet(null, form, clear, UNSTACK_MS);
  }

  constructor() {
    this.scrollLock.lock();
    const root = this.host.nativeElement;
    const onTouchStart = (event: TouchEvent): void => this.touchStart(event);
    const onTouchMove = (event: TouchEvent): void => this.touchMove(event);
    const onTouchEnd = (): void => this.touchEnd();
    root.addEventListener('touchstart', onTouchStart, { passive: true });
    root.addEventListener('touchmove', onTouchMove, { passive: false });
    root.addEventListener('touchend', onTouchEnd, { passive: true });
    root.addEventListener('touchcancel', onTouchEnd, { passive: true });
    inject(DestroyRef).onDestroy(() => {
      if (this.checkTimer) clearTimeout(this.checkTimer);
      this.scrollLock.unlock();
      root.removeEventListener('touchstart', onTouchStart);
      root.removeEventListener('touchmove', onTouchMove);
      root.removeEventListener('touchend', onTouchEnd);
      root.removeEventListener('touchcancel', onTouchEnd);
    });

    afterNextRender(() => {
      if (this.motion.reducedMotion()) return;
      const picker = this.pickerSheet();
      if (this.stacked() && picker) utils.set(picker, { scale: STACK_SCALE, translateY: STACK_LIFT });
      openSheet(this.scrimEl(), this.topSheet());
    });

    afterRenderEffect(() => {
      const platform = this.platform();
      untracked(() => {
        if (this.motion.reducedMotion()) return;
        const root = this.host.nativeElement;
        if (!platform) {
          const items = root.querySelectorAll('.platform');
          if (items.length === 0) return;
          utils.set(items, { opacity: 0 });
          animate(items, { opacity: [0, 1], scale: [0.7, 1], delay: stagger(18, { grid: [5, 5], from: 'first' }), duration: 500, ease: 'outBack' });
        } else {
          const fields = root.querySelectorAll('.head, .form > *');
          if (fields.length === 0) return;
          utils.set(fields, { opacity: 0 });
          animate(fields, { opacity: [0, 1], translateY: [12, 0], delay: stagger(50), duration: 450, ease: 'outCubic' });
        }
      });
    });
  }

  ngOnInit(): void {
    const existing = this.link();
    if (existing) {
      const meta = platformMeta(existing.platform);
      const handle = existing.handle ?? (meta.acceptsHandle ? handleFromUrl(meta, existing.url) : '');
      this.platform.set(existing.platform);
      this.handle.set(handle);
      this.url.set(handle ? '' : existing.url);
      this.savedHandle.set(handle);
      this.savedUrl.set(handle ? '' : existing.url);
      this.label.set(existing.label ?? '');
      this.cover.set(existing.coverUrl ?? null);
      this.coverMuted.set(existing.coverMuted ?? true);
      return;
    }
    const preset = this.preset();
    if (preset) this.platform.set(preset);
  }

  metaOf(platform: Platform): PlatformMeta {
    return platformMeta(platform);
  }

  choose(platform: Platform): void {
    if (this.drag.swallowedClick()) return;
    if (platformMeta(platform).adult && !this.adultOk()) {
      this.adultAsk.set(platform);
      return;
    }
    this.open(platform);
  }

  async acceptAdult(): Promise<void> {
    const pending = this.adultAsk();
    if (!pending || this.adultBusy()) return;
    this.adultBusy.set(true);
    try {
      await this.users.setAdult(true);
      this.auth.patchUser({ adult: true });
      this.adultOk.set(true);
      this.adultAsk.set(null);
      this.open(pending);
    } catch (error) {
      this.toast.error(this.errors.message(error, 'adult.error'));
    } finally {
      this.adultBusy.set(false);
    }
  }

  refuseAdult(): void {
    if (this.adultBusy()) return;
    this.adultAsk.set(null);
    this.toast.show(this.t('adult.denied'));
  }

  private open(platform: Platform): void {
    this.platform.set(platform);
    this.handle.set('');
    this.url.set('');
    this.dropCheck();
    if (this.motion.reducedMotion()) return;
    const picker = this.pickerSheet();
    if (picker) animate(picker, { scale: STACK_SCALE, translateY: STACK_LIFT, duration: SHEET_MS, ease: sheetEase });
    afterNextRender(
      () => {
        const form = this.host.nativeElement.querySelector('.sheet.form-sheet');
        if (form) openSheet(null, form);
      },
      { injector: this.injector },
    );
  }

  submit(generateTrailer = false): void {
    const platform = this.platform();
    if (!platform || !this.canSubmit()) return;
    const payload: CreateLinkPayload = { platform };
    const handle = this.handle().trim();
    const url = this.url().trim();
    const label = this.label().trim();
    const typed = this.typedUrl();
    if (typed && platform !== 'EMAIL') payload.url = typed;
    else if (handle) payload.handle = handle;
    if (!payload.url && url && platform !== 'EMAIL' && (!this.meta().acceptsHandle || !handle)) payload.url = url;
    if (label) payload.label = label;
    payload.coverUrl = this.cover();
    payload.coverType = this.cover() && /\.(mp4|webm|mov)(\?|#|$)/i.test(this.cover()!) ? 'VIDEO' : 'IMAGE';
    payload.coverMuted = this.coverMuted();
    this.save.emit({ payload, id: this.link()?.id ?? null, generateTrailer });
  }
}
