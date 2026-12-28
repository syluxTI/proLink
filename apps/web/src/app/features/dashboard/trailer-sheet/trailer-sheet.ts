import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { closeSheet, openSheet } from '../../../shared/motion/sheet-anim';
import { SheetDrag } from '../../../shared/motion/sheet-drag';
import type { Link } from '../../../core/api/api.types';
import { EntitlementsService } from '../../../core/entitlements/entitlements.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { MotionService } from '../../../core/motion/motion';
import { ScrollLockService } from '../../../core/motion/scroll-lock';
import { PlatformTextService } from '../../../core/platforms/platform-text';
import { platformMeta } from '../../../core/platforms/platforms';
import { MiniScreen } from '../../../shared/mini-screen/mini-screen';
import { PlatformIcon } from '../../../shared/platform-icon/platform-icon';
import { PremiumGate } from '../../../shared/premium-gate/premium-gate';
import { ProcessingVeil } from '../../../shared/processing-veil/processing-veil';

@Component({
  selector: 'app-trailer-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MiniScreen, PlatformIcon, PremiumGate, ProcessingVeil],
  host: {
    popover: 'manual',
    '(keydown.escape)': 'dismiss()',
  },
  template: `
    <div class="scrim" (click)="dismiss()"></div>
    <div class="sheet" role="dialog" aria-modal="true" [attr.aria-label]="t('trailer.aria')">
      <div class="topbar" (pointerdown)="drag.down($event)" (pointermove)="drag.move($event)" (pointerup)="drag.up($event)" (pointercancel)="drag.up($event)">
        <header class="handle">
          <span class="grabber" aria-hidden="true"></span>
        </header>
        <div class="head">
          <app-platform-icon [platform]="link().platform" [size]="44" />
          <div>
            <h2>{{ t('trailer.title', { platform: platformText.name(meta()) }) }}</h2>
            <p class="muted small">
              @if (claude()) {
                {{ t('trailer.claudeHint') }}
              } @else {
                {{ t('trailer.fallbackHint') }}
              }
            </p>
          </div>
        </div>
      </div>

      <app-premium-gate capability="AI_MEDIA_EDITING">
        <div class="gated">
          <div class="stage">
            <div class="preview" [class.wide]="true">
              <app-mini-screen [link]="previewLink()" [playing]="true" [interactive]="true" [filtering]="busy()" />
              @if (busy()) {
                <app-processing-veil />
              }
            </div>
          </div>

          <div class="field">
            <label>{{ t('trailer.pace') }}</label>
            <div class="segmented" role="radiogroup" [attr.aria-label]="t('trailer.paceAria')">
              <button type="button" role="radio" [attr.aria-checked]="mode() === 'hype'" [class.active]="mode() === 'hype'" (click)="mode.set('hype')">{{ t('trailer.pace.fast') }}</button>
              <button type="button" role="radio" [attr.aria-checked]="mode() === 'standard'" [class.active]="mode() === 'standard'" (click)="mode.set('standard')">{{ t('trailer.pace.classic') }}</button>
            </div>
            <span class="pace-desc-slot" aria-live="polite">
              @if (mode() === 'hype') {
                <span class="hint pace-desc">{{ t('trailer.pace.fastDesc') }}</span>
              } @else {
                <span class="hint pace-desc">{{ t('trailer.pace.classicDesc') }}</span>
              }
            </span>
          </div>

          <div class="field">
            <label for="ts-notes">{{ t('trailer.notes') }}</label>
            <textarea id="ts-notes" name="notes" rows="4" [maxlength]="maxNotes" [ngModel]="notes()" (ngModelChange)="notes.set($event)" [placeholder]="t('trailer.notesPlaceholder')"></textarea>
            <span class="hint">{{ t('trailer.notesHint', { count: notes().length, max: maxNotes }) }}</span>
          </div>
        </div>
      </app-premium-gate>

      @if (error(); as message) {
        <p class="error-box" role="alert">{{ message }}</p>
      }

      <div class="actions">
        @if (link().trailer) {
          <button type="button" class="btn btn-danger" (click)="remove.emit()" [disabled]="busy()">{{ t('trailer.remove') }}</button>
        }
        <span class="spacer"></span>
        <button type="button" class="btn btn-secondary" (click)="dismiss()">{{ t('common.close') }}</button>
        @if (!aiLocked()) {
          <button type="button" class="btn btn-primary" [class.is-loading]="busy()" (click)="generate.emit({ notes: notes().trim(), mode: mode() })" [disabled]="busy()">
            @if (busy()) {
              <span class="load-sweep" aria-hidden="true"></span>
              <span class="load-ring" aria-hidden="true"></span>
              <span class="load-text">{{ generatingLabel() }}</span>
              <span class="load-dots" aria-hidden="true"><i></i><i></i><i></i></span>
            } @else {
              ✦ {{ generateLabel() }}
            }
          </button>
        }
      </div>
    </div>
  `,
  styleUrl: './trailer-sheet.scss',
})
export class TrailerSheet {
  private readonly overlayHost = inject<ElementRef<HTMLElement & { showPopover?: () => void }>>(ElementRef);

  private readonly overlayBoot = afterNextRender(() => {
    try {
      this.overlayHost.nativeElement.showPopover?.();
    } catch {
      /* sem popover: segue como overlay fixo */
    }
  });

  readonly link = input.required<Link>();
  readonly claude = input(false);
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly generate = output<{ notes: string; mode: 'standard' | 'hype' }>();
  readonly mode = signal<'standard' | 'hype'>('hype');
  readonly remove = output<void>();
  readonly cancel = output<void>();

  readonly notes = signal('');
  readonly meta = computed(() => platformMeta(this.link().platform));
  readonly previewLink = computed(() => ({
    id: this.link().id,
    platform: this.link().platform,
    label: this.link().label,
    handle: this.link().handle,
    url: this.link().url,
    tileSize: 'L' as const,
    preview: this.link().preview,
    trailer: this.link().trailer?.status === 'READY' ? this.link().trailer!.script : null,
  }));

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = inject(MotionService);
  private readonly scrollLock = inject(ScrollLockService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly entitlements = inject(EntitlementsService);
  readonly aiLocked = computed(() => this.entitlements.locked('AI_MEDIA_EDITING'));
  readonly platformText = inject(PlatformTextService);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;
  readonly maxNotes = 800;
  readonly generatingLabel = computed(() => this.t('trailer.generating').replace(/[.…]+$/, ''));
  readonly generateLabel = computed(() => {
    if (this.link().trailer) return this.t('trailer.regenerate');
    if (this.mode() === 'hype') return this.t('trailer.generateAi');
    return this.t(this.claude() ? 'trailer.generateClaude' : 'trailer.generate');
  });

  private fechando = false;
  private scrollHeld = true;

  readonly drag = new SheetDrag({
    sheet: () => this.host.nativeElement.querySelector('.sheet'),
    scrim: () => this.host.nativeElement.querySelector('.scrim'),
    close: () => this.dismiss(),
    reducedMotion: () => this.motion.reducedMotion(),
  });

  private releaseScroll(): void {
    if (!this.scrollHeld) return;
    this.scrollHeld = false;
    this.scrollLock.unlock();
  }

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
    this.scrollLock.lock();
    this.destroyRef.onDestroy(() => this.releaseScroll());

    afterNextRender(() => {
      this.notes.set(this.link().trailer?.notes ?? '');
      if (this.link().trailer?.script?.mood && this.link().trailer!.script!.mood !== 'hype') this.mode.set('standard');
      if (this.motion.reducedMotion()) return;
      const root = this.host.nativeElement;
      const scrim = root.querySelector('.scrim');
      const sheet = root.querySelector('.sheet');
      openSheet(scrim, sheet);
    });
  }
}
