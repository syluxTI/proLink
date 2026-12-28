import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { closeSheet, openSheet } from '../../../shared/motion/sheet-anim';
import { SheetDrag } from '../../../shared/motion/sheet-drag';
import { ApiErrorService } from '../../../core/api/api-errors';
import { BillingService } from '../../../core/api/billing.service';
import { ConsentService } from '../../../core/consent/consent.service';
import type { CreditPack, Order, PixInstructions } from '../../../core/api/billing.types';
import { I18nService } from '../../../core/i18n/i18n.service';
import { MotionService } from '../../../core/motion/motion';
import { ScrollLockService } from '../../../core/motion/scroll-lock';
import { PixQr } from '../../../shared/pix-qr/pix-qr';

const POLL_MS = 1500;

type Stage = 'picking' | 'paying' | 'done';

@Component({
  selector: 'app-credit-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, PixQr],
  host: {
    popover: 'manual',
    '(keydown.escape)': 'dismiss()',
  },
  template: `
    <div class="scrim" (click)="dismiss()"></div>
    <div class="sheet liquid-glass" role="dialog" aria-modal="true" [attr.aria-label]="t('credits.title')">
      <header class="handle" (pointerdown)="drag.down($event)" (pointermove)="drag.move($event)" (pointerup)="drag.up($event)" (pointercancel)="drag.up($event)">
        <span class="grabber" aria-hidden="true"></span>
      </header>

      @if (stage() === 'done') {
        <div class="done">
          <span class="tick" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none"><path d="M5 13l4.5 4.5L19 7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </span>
          <h2>{{ t('credits.done.title', { amount: selectedLabel() }) }}</h2>
          <p class="muted">{{ t('credits.done.text', { people: selectedReach() }) }}</p>
          <button type="button" class="btn btn-primary" (click)="dismiss()">{{ t('common.done') }}</button>
        </div>
      } @else if (stage() === 'paying' && instructions(); as pix) {
        <header class="head drag-zone" (pointerdown)="drag.down($event)" (pointermove)="drag.move($event)" (pointerup)="drag.up($event)" (pointercancel)="drag.up($event)">
          <div>
            <p class="eyebrow">{{ t('credits.pay.eyebrow') }}</p>
            <h2>{{ i18n.formatTransactionCurrency(pix.amountCents) }}</h2>
            @if (i18n.formatLocalEstimate(pix.amountCents); as local) {
              <p class="muted small">{{ t('price.approxLocal', { amount: local }) }}</p>
            }
            <p class="muted small">{{ t('credits.pay.reference', { reference: pix.reference }) }}</p>
          </div>
          <div class="timer" [class.over]="expired()">
            <span class="note soft">{{ expired() ? t('billing.pix.windowClosed') : t('billing.pix.expiresIn') }}</span>
            <strong>{{ remaining() }}</strong>
          </div>
        </header>

        @if (pix.brcode; as brcode) {
          <div class="pay">
            <figure class="qr"><app-pix-qr [payload]="brcode" /></figure>
            <div class="pay-side">
              <p class="note soft">{{ t('credits.pay.hint', { count: pix.windowMinutes }) }}</p>
              <button type="button" class="btn btn-glass" (click)="copyCode()">
                {{ copied() ? t('billing.pix.codeCopied') : t('billing.pix.copyCode') }}
              </button>
              <p class="note soft">{{ t('billing.pix.fallback', { bank: pix.bank }) }} <span class="key">{{ pix.key }}</span></p>
            </div>
          </div>
        } @else {
          <div class="key-only">
            <p class="note soft">{{ t('billing.pix.keyLabel', { bank: pix.bank }) }}</p>
            <p class="key">{{ pix.key }}</p>
          </div>
        }

        @if (expired()) {
          <p class="warn" role="alert">{{ t('billing.pix.expiredNotice', { count: pix.windowMinutes }) }}</p>
        }

        <footer class="actions">
          <button type="button" class="btn btn-secondary" (click)="back()" [disabled]="busy()">{{ t('common.back') }}</button>
          <span class="waiting note soft"><span class="dot"></span> {{ t('billing.pix.waiting') }}</span>
        </footer>
      } @else {
        <header class="head drag-zone" (pointerdown)="drag.down($event)" (pointermove)="drag.move($event)" (pointerup)="drag.up($event)" (pointercancel)="drag.up($event)">
          <div>
            <p class="eyebrow">{{ t('credits.eyebrow') }}</p>
            <h2>{{ t('credits.title') }}</h2>
          </div>
        </header>

        <section class="explain">
          <p>{{ t('credits.how.text', { reach: reachPerBrl() }) }}</p>
          <p class="fee-notice">{{ t('credits.feeNotice') }}</p>
          <div class="tags" [attr.aria-label]="t('credits.how.channels')">
            @for (channel of channels(); track channel) {
              <span class="tag">{{ t('account.channels.' + channel + '.name') }}</span>
            }
          </div>
          <ul class="facts">
            <li>{{ t('credits.how.fact1') }}</li>
            <li>{{ t('credits.how.fact2') }}</li>
            <li>{{ t('credits.how.fact3') }}</li>
          </ul>
        </section>

        <section class="packs" role="radiogroup" [attr.aria-label]="t('credits.packsAria')">
          @for (pack of packs(); track pack.id) {
            <button
              type="button"
              role="radio"
              class="pack"
              [class.on]="selected() === pack.id"
              [class.featured]="pack.highlight"
              [attr.aria-checked]="selected() === pack.id"
              (click)="selected.set(pack.id)"
            >
              @if (pack.highlight) {
                <span class="pack-tag">{{ t('credits.best') }}</span>
              }
              <strong>{{ i18n.formatCurrency(pack.amountCents) }}</strong>
              <span class="note soft">{{ t('credits.reach', { people: i18n.formatNumber(pack.reachPeople) }) }}</span>
            </button>
          }
        </section>

        <div class="field">
          <label for="credit-payer">{{ t('billing.checkout.payerLabel') }}</label>
          <input
            id="credit-payer"
            type="text"
            autocomplete="name"
            [placeholder]="t('billing.checkout.payerPlaceholder')"
            [ngModel]="payerName()"
            (ngModelChange)="payerName.set($event)"
            (keydown.enter)="submit()"
          />
          <span class="note soft">{{ t('credits.payerHint') }}</span>
        </div>

        @if (error(); as message) {
          <p class="warn" role="alert">{{ message }}</p>
        }

        <footer class="actions">
          <button type="button" class="btn btn-secondary" (click)="dismiss()" [disabled]="busy()">{{ t('common.cancel') }}</button>
          <button type="button" class="btn btn-primary" (click)="submit()" [disabled]="busy() || !selected()">
            {{ busy() ? t('billing.checkout.submitting') : t('credits.cta', { amount: selectedLabel() }) }}
          </button>
        </footer>
      }
    </div>
  `,
  styleUrl: './credit-sheet.scss',
})
export class CreditSheet {
  readonly packs = input.required<CreditPack[]>();
  readonly reachPerBrl = input(150);
  readonly channels = input<string[]>([]);
  readonly close = output<void>();
  readonly credited = output<void>();

  private readonly billing = inject(BillingService);
  private readonly consent = inject(ConsentService);
  private readonly errors = inject(ApiErrorService);
  private readonly motion = inject(MotionService);
  private readonly scrollLock = inject(ScrollLockService);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly stage = signal<Stage>('picking');
  readonly selected = signal<string | null>(null);
  readonly payerName = signal('');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly instructions = signal<PixInstructions | null>(null);
  readonly order = signal<Order | null>(null);
  readonly copied = signal(false);
  readonly now = signal(Date.now());

  private poll: ReturnType<typeof setInterval> | null = null;
  private clock: ReturnType<typeof setInterval> | null = null;

  readonly selectedPack = computed(() => this.packs().find((pack) => pack.id === this.selected()) ?? null);
  readonly selectedLabel = computed(() => {
    const pack = this.selectedPack();
    return pack ? this.i18n.formatCurrency(pack.amountCents) : '';
  });
  readonly selectedReach = computed(() => this.i18n.formatNumber(this.selectedPack()?.reachPeople ?? 0));

  readonly remaining = computed(() => {
    const pix = this.instructions();
    if (!pix) return '00:00';
    const ms = new Date(pix.expiresAt).getTime() - this.now();
    if (ms <= 0) return '00:00';
    return `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
  });
  readonly expired = computed(() => {
    const pix = this.instructions();
    return pix ? new Date(pix.expiresAt).getTime() - this.now() <= 0 : false;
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
    const done = (): void => this.close.emit();
    if (this.motion.reducedMotion()) {
      done();
      return;
    }
    closeSheet(scrim, sheet, done);
  }

  constructor() {
    this.scrollLock.lock();
    inject(DestroyRef).onDestroy(() => {
      this.stopTimers();
      this.scrollLock.unlock();
    });
    afterNextRender(() => {
      const host = this.host.nativeElement as HTMLElement & { showPopover?: () => void };
      try {
        host.showPopover?.();
      } catch {
        /* popover indisponível: o componente segue como overlay comum */
      }
      const featured = this.packs().find((pack) => pack.highlight) ?? this.packs()[0];
      if (featured) this.selected.set(featured.id);
      if (this.motion.reducedMotion()) return;
      const root = this.host.nativeElement;
      const scrim = root.querySelector('.scrim');
      const sheet = root.querySelector('.sheet');
      openSheet(scrim, sheet);
    });
  }

  async submit(): Promise<void> {
    const packId = this.selected();
    if (!packId || this.busy()) return;
    const name = this.payerName().replace(/\s+/g, ' ').trim();
    if (name.split(' ').filter((part) => part.length > 1).length < 2) {
      this.error.set(this.t('billing.checkout.payerError'));
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const response = await this.billing.checkoutCredit(packId, name, this.consent.gaClientId());
      this.order.set(response.order);
      this.instructions.set(response.instructions);
      this.stage.set('paying');
      this.startTimers();
    } catch (cause) {
      this.error.set(this.errors.message(cause, 'billing.checkout.error'));
    } finally {
      this.busy.set(false);
    }
  }

  back(): void {
    this.stopTimers();
    void this.cancelOrder();
    this.instructions.set(null);
    this.stage.set('picking');
  }

  async copyCode(): Promise<void> {
    const code = this.instructions()?.brcode;
    if (!code) return;
    try {
      await this.document.defaultView?.navigator.clipboard.writeText(code);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2400);
    } catch {
      return;
    }
  }

  private async cancelOrder(): Promise<void> {
    const order = this.order();
    if (!order) return;
    this.order.set(null);
    await this.billing.cancelOrder(order.id).catch(() => null);
  }

  private async check(): Promise<void> {
    const order = this.order();
    if (!order) return;
    const result = await this.billing.orderStatus(order.id).catch(() => null);
    if (!result) return;
    this.order.set(result.order);
    if (result.order.status === 'PAID') {
      this.stopTimers();
      this.consent.reportPurchase({
        amountCents: result.order.amountCents,
        reference: result.order.reference,
      });
      this.stage.set('done');
      this.credited.emit();
    } else if (result.order.status !== 'AWAITING_PAYMENT') {
      this.stopTimers();
    }
  }

  private startTimers(): void {
    this.stopTimers();
    this.now.set(Date.now());
    this.clock = setInterval(() => this.now.set(Date.now()), 1000);
    this.poll = setInterval(() => void this.check(), POLL_MS);
  }

  private stopTimers(): void {
    if (this.poll) clearInterval(this.poll);
    if (this.clock) clearInterval(this.clock);
    this.poll = null;
    this.clock = null;
  }
}
