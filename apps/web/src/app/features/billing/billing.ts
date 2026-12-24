import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BillingService } from '../../core/api/billing.service';
import type { BillingOverview, CheckoutResponse, Order, PixInstructions, Plan, PlanCode, Subscription } from '../../core/api/billing.types';
import { ApiErrorService } from '../../core/api/api-errors';
import { PlanTextService } from '../../core/api/plan-text';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocalizedRoutes } from '../../core/i18n/localized-routes';
import { RichText } from '../../shared/rich-text/rich-text';
import { AuthService } from '../../core/auth/auth.service';
import { ConsentService } from '../../core/consent/consent.service';
import { ProfileViewIntent } from '../../core/ui/profile-view.intent';
import { ToastService } from '../../shared/toast/toast';
import { TopNav } from '../../shared/top-nav/top-nav';
import { Texture } from '../../shared/texture/texture';
import { MagneticDirective } from '../../shared/motion/magnetic.directive';
import { PixQr } from '../../shared/pix-qr/pix-qr';

const POLL_MS = 1000;

type Stage = 'overview' | 'form' | 'pix';

@Component({
  selector: 'app-billing',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, TopNav, Texture, MagneticDirective, PixQr, RichText],
  templateUrl: './billing.html',
  styleUrl: './billing.scss',
})
export class Billing {
  private readonly billing = inject(BillingService);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly profileView = inject(ProfileViewIntent);
  private readonly consent = inject(ConsentService);
  private readonly errors = inject(ApiErrorService);
  readonly planText = inject(PlanTextService);
  readonly urls = inject(LocalizedRoutes);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly overview = signal<BillingOverview | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly stage = signal<Stage>('overview');
  readonly selected = signal<PlanCode | null>(null);
  readonly payerName = signal('');
  readonly busy = signal(false);
  readonly formError = signal<string | null>(null);
  readonly instructions = signal<PixInstructions | null>(null);
  readonly order = signal<Order | null>(null);
  readonly now = signal(Date.now());
  readonly copied = signal(false);
  readonly copiedCode = signal(false);
  readonly blockedPlan = signal<PlanCode | null>(null);

  private poll: ReturnType<typeof setInterval> | null = null;
  private clock: ReturnType<typeof setInterval> | null = null;
  private checking = false;

  readonly subscription = computed(() => this.overview()?.subscription ?? null);
  readonly paidPlans = computed(() => this.overview()?.plans.filter((p) => p.priceCents > 0) ?? []);
  readonly payment = computed(() => this.overview()?.payment ?? null);
  readonly history = computed(() => this.overview()?.history ?? []);

  readonly selectedPlan = computed<Plan | null>(() => {
    const code = this.selected();
    return code ? (this.overview()?.plans.find((p) => p.code === code) ?? null) : null;
  });

  readonly blocked = computed(() => {
    const plan = this.blockedPlan();
    if (!plan) return null;
    const trial = plan === 'FREE_TRIAL';
    return {
      title: this.t(trial ? 'billing.locked.trialTitle' : 'billing.locked.expiredTitle'),
      text: this.t(trial ? 'billing.locked.trialText' : 'billing.locked.expiredText'),
    };
  });

  readonly statusLabel = computed(() => {
    const subscription = this.subscription();
    return subscription ? this.t(`billing.status.${subscription.status}`) : '';
  });

  readonly remaining = computed(() => {
    const instructions = this.instructions();
    if (!instructions) return null;
    const ms = new Date(instructions.expiresAt).getTime() - this.now();
    if (ms <= 0) return '00:00';
    const minutes = Math.floor(ms / 60000);
    const seconds = Math.floor((ms % 60000) / 1000);
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  });

  readonly expired = computed(() => {
    const instructions = this.instructions();
    return instructions ? new Date(instructions.expiresAt).getTime() - this.now() <= 0 : false;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => this.stopTimers());
    this.payerName.set(this.auth.user()?.name ?? '');
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const overview = await this.billing.overview(5000);
      this.overview.set(overview);
      const locked = this.route.snapshot.queryParamMap.get('bloqueado');
      if (locked === 'FREE_TRIAL' || locked === 'MONTHLY' || locked === 'ANNUAL') this.blockedPlan.set(locked);
      const wanted = this.route.snapshot.queryParamMap.get('plano');
      if (overview.pending) {
        this.resumePending(overview.pending);
      } else if (wanted === 'MONTHLY' || wanted === 'ANNUAL') {
        this.select(wanted);
      }
    } catch (error) {
      this.error.set(this.errors.message(error, 'billing.error.load'));
    } finally {
      this.loading.set(false);
    }
  }

  private resumePending(pending: CheckoutResponse): void {
    this.order.set(pending.order);
    this.selected.set(pending.order.plan);
    this.payerName.set(pending.order.payerName);
    this.instructions.set(pending.instructions);
    this.stage.set('pix');
    this.startTimers();
  }

  price(plan: Plan): string {
    return this.i18n.formatCurrency(plan.priceCents);
  }

  select(code: PlanCode): void {
    this.selected.set(code);
    this.formError.set(null);
    this.stage.set('form');
  }

  back(): void {
    this.stage.set('overview');
    this.formError.set(null);
  }

  async submit(): Promise<void> {
    const plan = this.selected();
    if (plan !== 'MONTHLY' && plan !== 'ANNUAL') return;
    const name = this.payerName().replace(/\s+/g, ' ').trim();
    if (name.split(' ').filter((part) => part.length > 1).length < 2) {
      this.formError.set(this.t('billing.checkout.payerError'));
      return;
    }
    this.busy.set(true);
    this.formError.set(null);
    try {
      const response = await this.billing.checkout(plan, name, this.consent.gaClientId());
      this.order.set(response.order);
      this.instructions.set(response.instructions);
      this.stage.set('pix');
      this.startTimers();
    } catch (error) {
      this.formError.set(this.errors.message(error, 'billing.checkout.error'));
    } finally {
      this.busy.set(false);
    }
  }

  async copyBrcode(): Promise<void> {
    const code = this.instructions()?.brcode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      this.copiedCode.set(true);
      setTimeout(() => this.copiedCode.set(false), 2400);
    } catch {
      this.toast.error(this.t('billing.toast.copyCodeManually'));
    }
  }

  async copyKey(): Promise<void> {
    const key = this.instructions()?.key;
    if (!key) return;
    try {
      await navigator.clipboard.writeText(key);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2200);
    } catch {
      this.toast.error(this.t('billing.toast.copyKeyManually'));
    }
  }

  async cancel(): Promise<void> {
    const order = this.order();
    if (!order) return;
    this.busy.set(true);
    try {
      await this.billing.cancelOrder(order.id);
      this.stopTimers();
      this.instructions.set(null);
      this.order.set(null);
      this.stage.set('overview');
      await this.refresh();
    } catch (error) {
      this.toast.error(this.errors.message(error, 'billing.toast.cancelFailed'));
    } finally {
      this.busy.set(false);
    }
  }

  async check(): Promise<void> {
    const order = this.order();
    if (!order || this.checking) return;
    this.checking = true;
    let result: { order: Order; subscription: Subscription } | null = null;
    try {
      result = await this.billing.orderStatus(order.id).catch(() => null);
    } finally {
      this.checking = false;
    }
    if (!result) return;
    this.order.set(result.order);
    if (result.order.status === 'PAID') {
      this.stopTimers();
      this.consent.reportPurchase({
        amountCents: result.order.amountCents,
        reference: result.order.reference,
      });
      this.toast.success(this.t('billing.toast.paid'));
      this.instructions.set(null);
      this.stage.set('overview');
      this.profileView.request();
      await this.router.navigateByUrl(this.urls.dashboard());
      await this.refresh();
    } else if (result.order.status !== 'AWAITING_PAYMENT') {
      this.stopTimers();
    }
  }

  private async refresh(): Promise<void> {
    const overview = await this.billing.overview().catch(() => null);
    if (overview) this.overview.set(overview);
  }

  private startTimers(): void {
    this.stopTimers();
    this.now.set(Date.now());
    this.clock = setInterval(() => this.now.set(Date.now()), 1000);
    this.poll = setInterval(() => void this.check(), POLL_MS);
    void this.check();
  }

  private stopTimers(): void {
    if (this.poll) clearInterval(this.poll);
    if (this.clock) clearInterval(this.clock);
    this.poll = null;
    this.clock = null;
  }
}
