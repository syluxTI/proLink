import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BillingService } from '../../core/api/billing.service';
import { formatBrl, type BillingOverview, type CheckoutResponse, type Order, type PixInstructions, type Plan, type PlanCode, type Subscription } from '../../core/api/billing.types';
import { errorMessage } from '../../core/api/api.types';
import { AuthService } from '../../core/auth/auth.service';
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
  imports: [DatePipe, FormsModule, RouterLink, TopNav, Texture, MagneticDirective, PixQr],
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

  readonly statusLabel = computed(() => {
    const subscription = this.subscription();
    if (!subscription) return '';
    switch (subscription.status) {
      case 'TRIALING':
        return 'Em teste';
      case 'ACTIVE':
        return 'Ativo';
      case 'EXPIRED':
        return 'Expirado';
      default:
        return 'Cancelado';
    }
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
      const overview = await this.billing.overview();
      this.overview.set(overview);
      const wanted = this.route.snapshot.queryParamMap.get('plano');
      if (overview.pending) {
        this.resumePending(overview.pending);
      } else if (wanted === 'MONTHLY' || wanted === 'ANNUAL') {
        this.select(wanted);
      }
    } catch (error) {
      this.error.set(errorMessage(error, 'Não foi possível carregar sua assinatura.'));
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
    return formatBrl(plan.priceCents);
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
      this.formError.set('Escreva o nome completo, igual ao da conta de quem vai pagar.');
      return;
    }
    this.busy.set(true);
    this.formError.set(null);
    try {
      const response = await this.billing.checkout(plan, name);
      this.order.set(response.order);
      this.instructions.set(response.instructions);
      this.stage.set('pix');
      this.startTimers();
    } catch (error) {
      this.formError.set(errorMessage(error, 'Não foi possível abrir o pagamento.'));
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
      this.toast.error('Copie o código manualmente.');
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
      this.toast.error('Copie a chave manualmente.');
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
      this.toast.error(errorMessage(error, 'Não foi possível cancelar.'));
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
      this.toast.success('Pagamento identificado. Acesso liberado!');
      this.instructions.set(null);
      this.stage.set('overview');
      this.profileView.request();
      await this.router.navigateByUrl('/app');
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
