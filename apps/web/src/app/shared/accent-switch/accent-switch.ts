import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { MotionService } from '../../core/motion/motion';
import { AccentIntent } from '../../core/ui/accent.intent';

const SPLASH_MS = 860;
const CLOSE_MS = 340;

@Component({
  selector: 'app-accent-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.off]': '!accent.available()',
    '(document:keydown.escape)': 'close()',
    '(document:click)': 'onDocumentClick($event)',
  },
  template: `
    @if (accent.available()) {
      <span class="ripple r1" [class.go]="splash()" [style.--ink]="value()" aria-hidden="true"></span>
      <span class="ripple r2" [class.go]="splash()" [style.--ink]="value()" aria-hidden="true"></span>

      <button
        type="button"
        class="trigger liquid-glass rich"
        [class.splash]="splash()"
        [attr.aria-label]="t('dashboard.profile.accent')"
        [attr.aria-expanded]="open()"
        aria-haspopup="menu"
        [title]="t('dashboard.profile.accent')"
        (click)="toggle($event)"
      >
        <span class="orb" [style.background]="value()"></span>
      </button>

      @if (open() || leaving()) {
        <span class="neck" [class.out]="leaving()" aria-hidden="true"></span>

        <div class="bubble liquid-glass rich" [class.out]="leaving()" role="menu" [attr.aria-label]="t('dashboard.profile.accent')">
          <header class="bubble-head">
            <p class="label">{{ t('dashboard.profile.accent') }}</p>
            <span class="code">{{ value().toUpperCase() }}</span>
          </header>

          <div class="drops" role="radiogroup" [attr.aria-label]="t('dashboard.profile.accent')">
            @for (color of accent.swatches; track color; let i = $index) {
              <button
                type="button"
                class="drop"
                role="radio"
                [style.--i]="i"
                [class.on]="selected() === color.toUpperCase()"
                [attr.aria-checked]="selected() === color.toUpperCase()"
                [attr.aria-label]="color"
                [title]="color"
                (click)="pick(color)"
              >
                <span class="bead" [style.background]="color"></span>
              </button>
            }

            <label
              class="drop custom"
              [style.--i]="accent.swatches.length"
              [class.on]="isCustom()"
              [attr.aria-label]="t('dashboard.profile.customColor')"
              [title]="t('dashboard.profile.customColor')"
            >
              <span class="bead" [style.background]="value()"></span>
              <span class="pen" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none">
                  <path d="M4 20h4l10.5-10.5a2.1 2.1 0 00-3-3L5 17v3z" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
                </svg>
              </span>
              <input type="color" [value]="value()" (input)="pick($any($event.target).value)" />
            </label>
          </div>
        </div>
      }
    }
  `,
  styleUrl: './accent-switch.scss',
})
export class AccentSwitch {
  readonly accent = inject(AccentIntent);
  private readonly i18n = inject(I18nService);
  private readonly motion = inject(MotionService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly t = this.i18n.t;

  readonly open = signal(false);
  readonly leaving = signal(false);
  readonly splash = signal(false);

  readonly value = computed(() => this.accent.accent());
  readonly selected = computed(() => this.value().toUpperCase());
  readonly isCustom = computed(() => !this.accent.swatches.some((color) => color.toUpperCase() === this.selected()));

  private splashTimer: ReturnType<typeof setTimeout> | null = null;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;

  toggle(event: Event): void {
    event.stopPropagation();
    if (this.open()) {
      this.close();
      return;
    }
    this.ripple();
    this.leaving.set(false);
    if (this.closeTimer) clearTimeout(this.closeTimer);
    this.open.set(true);
  }

  close(): void {
    if (!this.open()) return;
    if (this.motion.reducedMotion()) {
      this.open.set(false);
      return;
    }
    this.leaving.set(true);
    this.open.set(false);
    if (this.closeTimer) clearTimeout(this.closeTimer);
    this.closeTimer = setTimeout(() => this.leaving.set(false), CLOSE_MS);
  }

  onDocumentClick(event: Event): void {
    if (!this.open()) return;
    const target = event.target as Node | null;
    if (target && this.host.nativeElement.contains(target)) return;
    this.close();
  }

  pick(color: string): void {
    this.accent.set(color.toUpperCase());
    this.ripple();
  }

  private ripple(): void {
    if (this.motion.reducedMotion()) return;
    this.splash.set(false);
    if (this.splashTimer) clearTimeout(this.splashTimer);
    requestAnimationFrame(() => {
      this.splash.set(true);
      this.splashTimer = setTimeout(() => this.splash.set(false), SPLASH_MS);
    });
  }
}
