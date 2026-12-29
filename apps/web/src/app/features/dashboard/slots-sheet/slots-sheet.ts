import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, inject, output } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { MotionService } from '../../../core/motion/motion';
import { PageRecedeService } from '../../../core/motion/page-recede';
import { ScrollLockService } from '../../../core/motion/scroll-lock';
import { closeSheet, openSheet } from '../../../shared/motion/sheet-anim';
import { SheetDrag } from '../../../shared/motion/sheet-drag';

@Component({
  selector: 'app-slots-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    popover: 'manual',
    '(keydown.escape)': 'dismiss()',
  },
  template: `
    <div class="scrim" (click)="dismiss()"></div>
    <div class="sheet liquid-glass" role="dialog" aria-modal="true" [attr.aria-label]="t('layout.slots.title')">
      <header
        class="top"
        (pointerdown)="drag.handleDown($event)"
        (pointermove)="drag.move($event)"
        (pointerup)="drag.up($event)"
        (pointercancel)="drag.up($event)"
      >
        <span class="grabber" aria-hidden="true"></span>
        <h2>{{ t('layout.slots.title') }}</h2>
      </header>

      <div class="body">
        <ng-content />
      </div>

      <footer class="foot">
        <button type="button" class="close" (click)="dismiss()" [attr.aria-label]="t('common.close')" [attr.title]="t('common.close')">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
          </svg>
        </button>
      </footer>
    </div>
  `,
  styleUrl: './slots-sheet.scss',
})
export class SlotsSheet {
  readonly close = output<void>();

  private readonly motion = inject(MotionService);
  private readonly scrollLock = inject(ScrollLockService);
  private readonly recede = inject(PageRecedeService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly t = inject(I18nService).t;

  private closing = false;

  readonly drag = new SheetDrag({
    sheet: () => this.host.nativeElement.querySelector('.sheet'),
    scrim: () => this.host.nativeElement.querySelector('.scrim'),
    close: () => this.dismiss(),
    reducedMotion: () => this.motion.reducedMotion(),
    onProgress: (ratio) => this.recede.drag(ratio),
  });

  constructor() {
    this.scrollLock.lock();
    inject(DestroyRef).onDestroy(() => {
      this.recede.leave(true);
      this.scrollLock.unlock();
    });
    afterNextRender(() => {
      const root = this.host.nativeElement as HTMLElement & { showPopover?: () => void };
      try {
        root.showPopover?.();
      } catch {
        /* popover indisponível: o componente segue como overlay comum */
      }
      if (this.motion.reducedMotion()) return;
      this.recede.enter();
      openSheet(root.querySelector('.scrim'), root.querySelector('.sheet'));
    });
  }

  dismiss(): void {
    if (this.closing) return;
    this.closing = true;
    const root = this.host.nativeElement;
    const done = (): void => this.close.emit();
    if (this.motion.reducedMotion()) {
      done();
      return;
    }
    this.recede.leave();
    closeSheet(root.querySelector('.scrim'), root.querySelector('.sheet'), done);
  }
}
