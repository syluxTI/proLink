import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { MotionService } from '../../core/motion/motion';

const CHIP_OUT_MS = 220;
const EDGE_PX = 2;

interface Chip {
  key: string;
  out: boolean;
}

@Component({
  selector: 'app-keyword-pills',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.still]': 'reduced()',
    '[class.numbed]': 'disabled()',
  },
  template: `
    @if (chips().length) {
      <div class="picked">
        @for (chip of chips(); track chip.key) {
          <span class="picked-chip" [class.out]="chip.out">
            <span class="picked-text">{{ chip.key }}</span>
            <button
              type="button"
              class="kill"
              [disabled]="disabled()"
              [attr.aria-label]="t('common.remove') + ': ' + chip.key"
              (click)="remove(chip.key)"
            >
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M7.5 7.5 16.5 16.5M16.5 7.5 7.5 16.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
              </svg>
            </button>
          </span>
        }
      </div>
    }

    <div class="rail">
      <div
        class="scroller"
        #scroller
        role="group"
        [class.melt-head]="!atStart()"
        [class.melt-tail]="!atEnd()"
        (scroll)="onScroll()"
      >
        @for (option of options(); track option) {
          <button
            type="button"
            class="pill"
            [class.on]="chosen().has(option)"
            [class.numb]="blocked(option)"
            [attr.aria-pressed]="chosen().has(option)"
            [disabled]="disabled() || blocked(option)"
            (click)="toggle(option)"
          >
            {{ option }}
          </button>
        }
      </div>
      <span class="fade head" [class.on]="!atStart()" aria-hidden="true"></span>
      <span class="fade tail" [class.on]="!atEnd()" aria-hidden="true"></span>
    </div>
  `,
  styleUrl: './keyword-pills.scss',
})
export class KeywordPills {
  readonly options = input.required<readonly string[]>();
  readonly selected = input<readonly string[]>([]);
  readonly max = input(6);
  readonly disabled = input(false);
  readonly selectedChange = output<string[]>();

  private readonly i18n = inject(I18nService);
  private readonly motion = inject(MotionService);
  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');

  readonly t = this.i18n.t;
  readonly reduced = this.motion.reducedMotion;

  readonly atStart = signal(true);
  readonly atEnd = signal(true);

  private readonly leaving = signal<readonly string[]>([]);
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private watcher: ResizeObserver | null = null;

  readonly chosen = computed(() => new Set(this.selected()));
  readonly full = computed(() => this.selected().length >= this.max());
  readonly chips = computed<Chip[]>(() => {
    const picked = this.selected();
    const list: Chip[] = picked.map((key) => ({ key, out: false }));
    for (const key of this.leaving()) {
      if (!picked.includes(key)) list.push({ key, out: true });
    }
    return list;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      for (const timer of this.timers.values()) clearTimeout(timer);
      this.timers.clear();
      this.watcher?.disconnect();
    });

    afterNextRender(() => {
      this.measure();
      const host = this.scroller()?.nativeElement;
      if (!host || typeof ResizeObserver === 'undefined') return;
      this.watcher = new ResizeObserver(() => this.measure());
      this.watcher.observe(host);
    });

    afterRenderEffect(() => {
      this.options();
      this.selected();
      untracked(() => this.measure());
    });
  }

  blocked(keyword: string): boolean {
    return this.full() && !this.chosen().has(keyword);
  }

  toggle(keyword: string): void {
    if (this.disabled()) return;
    const current = this.selected();
    if (current.includes(keyword)) {
      this.fade(keyword);
      this.selectedChange.emit(current.filter((key) => key !== keyword));
      return;
    }
    if (current.length >= this.max()) return;
    this.selectedChange.emit([...current, keyword]);
  }

  remove(keyword: string): void {
    if (this.disabled()) return;
    if (!this.chosen().has(keyword)) return;
    this.fade(keyword);
    this.selectedChange.emit(this.selected().filter((key) => key !== keyword));
  }

  onScroll(): void {
    this.measure();
  }

  private fade(keyword: string): void {
    if (this.reduced()) return;
    const pending = this.timers.get(keyword);
    if (pending) clearTimeout(pending);
    this.leaving.update((list) => (list.includes(keyword) ? list : [...list, keyword]));
    this.timers.set(
      keyword,
      setTimeout(() => {
        this.timers.delete(keyword);
        this.leaving.update((list) => list.filter((key) => key !== keyword));
      }, CHIP_OUT_MS),
    );
  }

  private measure(): void {
    const host = this.scroller()?.nativeElement;
    if (!host) return;
    const span = host.scrollWidth - host.clientWidth;
    const left = Math.abs(host.scrollLeft);
    this.atStart.set(left <= EDGE_PX);
    this.atEnd.set(span <= EDGE_PX || left >= span - EDGE_PX);
  }
}
