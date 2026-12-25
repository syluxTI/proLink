import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, afterRenderEffect, computed, inject, input, output, signal, untracked } from '@angular/core';
import { animate, stagger, utils } from 'animejs';
import { closeSheet, openSheet } from '../../../shared/motion/sheet-anim';
import { SheetDrag } from '../../../shared/motion/sheet-drag';
import { MotionService } from '../../../core/motion/motion';
import { FormsModule } from '@angular/forms';
import type { CreateLinkPayload, Link, Platform } from '../../../core/api/api.types';
import { I18nService } from '../../../core/i18n/i18n.service';
import { PlatformTextService } from '../../../core/platforms/platform-text';
import { PLATFORM_LIST, platformMeta, type PlatformMeta } from '../../../core/platforms/platforms';
import { MAX_VIDEO_SECONDS } from '../../../core/api/uploads.service';
import { PlatformIcon } from '../../../shared/platform-icon/platform-icon';
import { ImagePicker } from '../../../shared/image-picker/image-picker';
import { PremiumGate } from '../../../shared/premium-gate/premium-gate';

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
  imports: [FormsModule, PlatformIcon, ImagePicker, PremiumGate],
  host: {
    popover: 'manual',
    '(keydown.escape)': 'dismiss()',
  },
  template: `
    <div class="scrim" (click)="dismiss()"></div>
    <div class="sheet" role="dialog" aria-modal="true" [attr.aria-label]="t(link() ? 'linkEditor.aria.edit' : 'linkEditor.aria.add')">
      <header class="handle" (pointerdown)="drag.down($event)" (pointermove)="drag.move($event)" (pointerup)="drag.up($event)" (pointercancel)="drag.up($event)">
        <span class="grabber" aria-hidden="true"></span>
      </header>
      @if (!platform()) {
        <h2 class="drag-zone" (pointerdown)="drag.down($event)" (pointermove)="drag.move($event)" (pointerup)="drag.up($event)" (pointercancel)="drag.up($event)">{{ t('linkEditor.chooseTitle') }}</h2>
        <div class="platform-grid">
          @for (item of platforms; track item.key) {
            <button type="button" class="platform" (click)="choose(item.key)">
              <app-platform-icon [platform]="item.key" [size]="52" />
              <span>{{ platformText.name(item) }}</span>
            </button>
          }
        </div>
      } @else {
        <form (ngSubmit)="submit()" class="form">
          <div class="head drag-zone" (pointerdown)="drag.down($event)" (pointermove)="drag.move($event)" (pointerup)="drag.up($event)" (pointercancel)="drag.up($event)">
            @if (!link()) {
              <button type="button" class="back" (click)="platform.set(null)" [attr.aria-label]="t('linkEditor.backToList')">‹</button>
            }
            <app-platform-icon [platform]="platform()!" [size]="44" />
            <div>
              <h2>{{ platformText.name(meta()) }}</h2>
              <p class="muted small">{{ t(link() ? 'linkEditor.subtitleEdit' : 'linkEditor.subtitleNew') }}</p>
            </div>
          </div>

          @if (meta().acceptsHandle) {
            <div class="field">
              <label for="le-handle">{{ handleLabel() }}</label>
              <div class="prefixed">
                @if (meta().prefix) {
                  <span class="prefix">{{ meta().prefix }}</span>
                }
                <input id="le-handle" name="handle" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" [ngModel]="handle()" (ngModelChange)="handle.set($event)" [placeholder]="platformText.handlePlaceholder(meta())" />
              </div>
              @if (platform() !== 'EMAIL') {
                <span class="hint">{{ t('linkEditor.handleHint') }}</span>
              }
            </div>
          } @else {
            <div class="field">
              <label for="le-url">{{ t('linkEditor.url') }}</label>
              <input id="le-url" name="url" type="url" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" [ngModel]="url()" (ngModelChange)="url.set($event)" [placeholder]="platformText.urlPlaceholder(meta())" />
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
            <button type="button" class="btn btn-secondary" (click)="dismiss()">{{ t('common.cancel') }}</button>
            <button type="submit" class="btn btn-primary" [disabled]="!canSubmit() || busy()">
              {{ busy() ? t('common.saving') : link() ? t('common.save') : t('common.add') }}
            </button>
          </div>
        </form>
      }
    </div>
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
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly save = output<LinkEditorResult>();
  readonly cancel = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = inject(MotionService);
  readonly platformText = inject(PlatformTextService);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;
  readonly maxVideoSeconds = MAX_VIDEO_SECONDS;

  readonly platforms = PLATFORM_LIST;
  readonly platform = signal<Platform | null>(null);
  readonly handle = signal('');
  readonly url = signal('');
  readonly label = signal('');
  readonly cover = signal<string | null>(null);
  readonly coverMuted = signal(true);

  readonly meta = computed(() => platformMeta(this.platform() ?? 'CUSTOM'));
  readonly handleLabel = computed(() => {
    const platform = this.platform();
    if (platform === 'WHATSAPP') return this.t('linkEditor.handle.phone');
    if (platform === 'EMAIL') return this.t('linkEditor.handle.email');
    return this.t('linkEditor.handle.user');
  });
  readonly canSubmit = computed(() => {
    const platform = this.platform();
    if (!platform) return false;
    if (platform === 'EMAIL') return this.handle().trim().length > 3;
    if (this.meta().acceptsHandle) return this.handle().trim().length > 0 || this.url().trim().length > 0;
    return this.url().trim().length > 0;
  });

  private fechando = false;

  readonly drag = new SheetDrag({
    sheet: () => this.host.nativeElement.querySelector('.sheet'),
    scrim: () => this.host.nativeElement.querySelector('.scrim'),
    close: () => this.dismiss(),
    reducedMotion: () => this.motion.reducedMotion(),
  });

  dismiss(): void {
    if (this.fechando) return;
    this.fechando = true;
    const root = this.host.nativeElement;
    const scrim = root.querySelector('.scrim');
    const sheet = root.querySelector('.sheet');
    const done = (): void => this.cancel.emit();
    if (this.motion.reducedMotion()) {
      done();
      return;
    }
    closeSheet(scrim, sheet, done);
  }

  constructor() {
    afterNextRender(() => {
      if (this.motion.reducedMotion()) return;
      const root = this.host.nativeElement;
      const scrim = root.querySelector('.scrim');
      const sheet = root.querySelector('.sheet');
      openSheet(scrim, sheet);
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
          const fields = root.querySelectorAll('.form > *');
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
      this.label.set(existing.label ?? '');
      this.cover.set(existing.coverUrl ?? null);
      this.coverMuted.set(existing.coverMuted ?? true);
    }
  }

  choose(platform: Platform): void {
    this.platform.set(platform);
    this.handle.set('');
    this.url.set('');
  }

  submit(generateTrailer = false): void {
    const platform = this.platform();
    if (!platform || !this.canSubmit()) return;
    const payload: CreateLinkPayload = { platform };
    const handle = this.handle().trim();
    const url = this.url().trim();
    const label = this.label().trim();
    if (handle) payload.handle = handle;
    if (url && platform !== 'EMAIL' && (!this.meta().acceptsHandle || !handle)) payload.url = url;
    if (label) payload.label = label;
    payload.coverUrl = this.cover();
    payload.coverType = this.cover() && /\.(mp4|webm|mov)(\?|#|$)/i.test(this.cover()!) ? 'VIDEO' : 'IMAGE';
    payload.coverMuted = this.coverMuted();
    this.save.emit({ payload, id: this.link()?.id ?? null, generateTrailer });
  }
}
