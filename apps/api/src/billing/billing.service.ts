import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreditsService } from '../credits/credits.service.js';
import { MailService } from '../mail/mail.service.js';
import { PaymentsPulse } from '../payments/payments.pulse.js';
import { ReferralsService } from '../referrals/referrals.service.js';
import { buildWelcomeMail } from '../mail/templates/welcome.js';
import { formatBrl, planCatalog, type PlanDefinition, type PlanEntitlements } from './plans.js';
import { creditCatalog, estimatedReach, findCreditPack, type CreditCatalog } from './credits.js';
import { payerKey } from './payer-name.js';
import { buildPixCode } from './pix-brcode.js';
import { Ga4Service } from '../analytics/ga4.service.js';
import { buildCreditMail } from '../mail/templates/credit.js';
import type { CheckoutDto, CreditCheckoutDto } from './dto/billing.dto.js';
import type { Order, Payment, Subscription } from '../generated/prisma/client.js';
import type { PlanCode, SubscriptionStatus } from '../generated/prisma/enums.js';

const REFERENCE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const DAY_MS = 86_400_000;
const ORDER_STATUS_SWEEP_TIMEOUT_MS = 2_500;
export const SUBSCRIPTION_SWEEP_LIMIT = 500;

export interface SubscriptionView {
  plan: PlanCode;
  planName: string;
  status: SubscriptionStatus;
  startedAt: string;
  currentPeriodEnd: string;
  daysLeft: number;
  trialUsed: boolean;
  entitlements: PlanEntitlements;
}

export interface OrderView {
  id: string;
  reference: string;
  kind: Order['kind'];
  plan: PlanCode | null;
  planName: string;
  creditCents: number;
  amountCents: number;
  amountLabel: string;
  payerName: string;
  status: Order['status'];
  expiresAt: string;
  paidAt: string | null;
  createdAt: string;
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);
  welcomeTask: Promise<void> = Promise.resolve();

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly pulse: PaymentsPulse,
    private readonly referrals: ReferralsService,
    private readonly ledger: CreditsService,
    private readonly ga4: Ga4Service,
  ) {}

  get plans(): PlanDefinition[] {
    return planCatalog({ trialDays: this.env.trialDays, referralRewardCents: this.env.referral.rewardCents });
  }

  plan(code: PlanCode): PlanDefinition {
    const found = this.plans.find((p) => p.code === code);
    if (!found) throw new NotFoundException(`Unknown plan ${code}`);
    return found;
  }

  get credits(): CreditCatalog {
    return creditCatalog(this.env.trafficReachPerBrl);
  }

  catalog() {
    return {
      plans: this.plans,
      credits: this.credits,
      payment: {
        method: 'PIX',
        bank: this.env.pix.bank,
        key: this.env.pix.key ?? null,
        receiver: this.env.pix.receiver ?? null,
        configured: Boolean(this.env.pix.key && this.env.pix.receiver),
      },
    };
  }

  async overview(userId: string) {
    const subscription = await this.ensure(userId);
    const pending = await this.prisma.order.findFirst({
      where: { userId, status: 'AWAITING_PAYMENT', expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    const history = await this.prisma.order.findMany({
      where: { userId, status: { in: ['PAID', 'EXPIRED', 'CANCELED'] } },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    return {
      subscription: this.view(subscription),
      pending: pending ? this.checkoutView(pending) : null,
      history: history.map((order) => this.orderView(order)),
      ...this.catalog(),
    };
  }

  async ensure(userId: string): Promise<Subscription> {
    const existing = await this.prisma.subscription.findUnique({ where: { userId } });
    if (existing) return this.settle(existing);

    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { createdAt: true, email: true } });
    if (!user) throw new NotFoundException('User not found');
    const startedAt = await this.trialAnchor(user.email, user.createdAt);
    const trialEnd = new Date(startedAt.getTime() + this.env.trialDays * DAY_MS);
    const created = await this.prisma.subscription.create({
      data: {
        userId,
        plan: 'FREE_TRIAL',
        status: trialEnd.getTime() > Date.now() ? 'TRIALING' : 'EXPIRED',
        startedAt,
        trialUsedAt: startedAt,
        currentPeriodEnd: trialEnd,
      },
    });
    return this.settle(created);
  }

  private async trialAnchor(email: string | null | undefined, fallback: Date): Promise<Date> {
    const normalized = (email ?? '').trim().toLowerCase();
    if (!normalized) return fallback;
    const emailHash = createHash('sha256').update(normalized, 'utf8').digest('hex');
    const existing = await this.prisma.trialGrant.findUnique({ where: { emailHash } });
    if (existing) {
      await this.prisma.trialGrant.update({
        where: { emailHash },
        data: { grants: { increment: 1 } },
      });
      this.logger.warn(`Trial reaproveitado para um e-mail que ja recebeu periodo gratuito em ${existing.firstGrantedAt.toISOString()}`);
      return existing.firstGrantedAt;
    }
    const created = await this.prisma.trialGrant.create({ data: { emailHash, firstGrantedAt: fallback } });
    return created.firstGrantedAt;
  }

  async checkout(userId: string, dto: CheckoutDto) {
    const plan = this.plan(dto.plan);
    if (plan.priceCents <= 0) throw new BadRequestException('This plan does not require a payment');
    if (!this.env.pix.key || !this.env.pix.receiver) {
      throw new BadRequestException('A chave Pix de recebimento ainda não foi configurada.');
    }
    await this.ensure(userId);

    const open = await this.openOrder(userId);
    if (open) {
      if (open.kind === 'PLAN' && open.plan === plan.code) return this.checkoutView(open);
      await this.prisma.order.update({ where: { id: open.id }, data: { status: 'CANCELED' } });
    }

    const order = await this.prisma.order.create({
      data: {
        reference: await this.nextReference(),
        userId,
        kind: 'PLAN',
        plan: plan.code,
        amountCents: plan.priceCents,
        payerName: dto.payerName,
        payerKey: payerKey(dto.payerName),
        status: 'AWAITING_PAYMENT',
        gaClientId: dto.gaClientId ?? null,
        expiresAt: new Date(Date.now() + this.env.payments.matchWindowMinutes * 60_000),
      },
    });
    this.logger.log(`Order ${order.reference} opened for plan ${plan.code} (${formatBrl(plan.priceCents)})`);
    void this.pulse.ping('checkout');
    return this.checkoutView(order);
  }

  async checkoutCredit(userId: string, dto: CreditCheckoutDto) {
    const pack = findCreditPack(dto.packId, this.env.trafficReachPerBrl);
    if (!pack) throw new NotFoundException(`Unknown credit pack ${dto.packId}`);
    if (!this.env.pix.key || !this.env.pix.receiver) {
      throw new BadRequestException('A chave Pix de recebimento ainda não foi configurada.');
    }
    await this.ensure(userId);

    const open = await this.openOrder(userId);
    if (open) {
      if (open.kind === 'TRAFFIC_CREDIT' && open.amountCents === pack.amountCents) return this.checkoutView(open);
      await this.prisma.order.update({ where: { id: open.id }, data: { status: 'CANCELED' } });
    }

    const order = await this.prisma.order.create({
      data: {
        reference: await this.nextReference(),
        userId,
        kind: 'TRAFFIC_CREDIT',
        plan: null,
        creditCents: pack.amountCents,
        amountCents: pack.amountCents,
        payerName: dto.payerName,
        payerKey: payerKey(dto.payerName),
        status: 'AWAITING_PAYMENT',
        gaClientId: dto.gaClientId ?? null,
        expiresAt: new Date(Date.now() + this.env.payments.matchWindowMinutes * 60_000),
      },
    });
    this.logger.log(`Order ${order.reference} opened for ${formatBrl(pack.amountCents)} of traffic credit`);
    void this.pulse.ping('checkout');
    return this.checkoutView(order);
  }

  private openOrder(userId: string) {
    return this.prisma.order.findFirst({
      where: { userId, status: 'AWAITING_PAYMENT', expiresAt: { gt: new Date() } },
    });
  }

  async orderStatus(userId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, userId } });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status === 'AWAITING_PAYMENT' && order.expiresAt > new Date()) {
      await this.pulse.ping('order-status', ORDER_STATUS_SWEEP_TIMEOUT_MS);
      const refreshed = await this.prisma.order.findFirst({ where: { id: orderId, userId } });
      if (refreshed) {
        return { order: this.orderView(await this.expireIfNeeded(refreshed)), subscription: this.view(await this.ensure(userId)) };
      }
    }
    const settled = await this.expireIfNeeded(order);
    return { order: this.orderView(settled), subscription: this.view(await this.ensure(userId)) };
  }

  async cancelOrder(userId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, userId } });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== 'AWAITING_PAYMENT') return this.orderView(order);
    const updated = await this.prisma.order.update({ where: { id: order.id }, data: { status: 'CANCELED' } });
    return this.orderView(updated);
  }

  async entitlements(userId: string): Promise<PlanEntitlements> {
    const subscription = await this.ensure(userId);
    if (subscription.status === 'EXPIRED' || subscription.status === 'CANCELED') {
      return { maxLinks: 0, aiTrailers: false, customBackground: false, customDomain: false, prioritySupport: false };
    }
    return this.plan(subscription.plan).entitlements;
  }

  async assertActive(userId: string, action: string): Promise<void> {
    const subscription = await this.ensure(userId);
    if (subscription.status === 'EXPIRED' || subscription.status === 'CANCELED') {
      throw new ForbiddenException(`Seu plano expirou. Renove a assinatura para ${action}.`);
    }
  }

  async assertCanAddLink(userId: string, currentCount: number): Promise<void> {
    const entitlements = await this.entitlements(userId);
    if (entitlements.maxLinks === null) return;
    if (currentCount >= entitlements.maxLinks) {
      throw new ForbiddenException(
        entitlements.maxLinks === 0
          ? 'Seu plano expirou. Renove a assinatura para adicionar novas redes.'
          : `Seu plano permite até ${entitlements.maxLinks} redes. Faça upgrade para adicionar mais.`,
      );
    }
  }

  async activate(order: Order, payment: Payment): Promise<void> {
    if (order.kind === 'TRAFFIC_CREDIT') return this.creditTraffic(order, payment);
    const plan = this.plan(order.plan ?? 'MONTHLY');
    const paidAt = payment.receivedAt;
    const periodEnd = new Date(paidAt.getTime() + plan.durationDays * DAY_MS);

    const subscription = await this.prisma.subscription.findUnique({ where: { userId: order.userId } });
    const base =
      subscription && subscription.status === 'ACTIVE' && subscription.currentPeriodEnd > paidAt
        ? new Date(subscription.currentPeriodEnd.getTime() + plan.durationDays * DAY_MS)
        : periodEnd;

    await this.prisma.$transaction([
      this.prisma.order.update({ where: { id: order.id }, data: { status: 'PAID', paidAt } }),
      this.prisma.subscription.upsert({
        where: { userId: order.userId },
        create: {
          userId: order.userId,
          plan: plan.code,
          status: 'ACTIVE',
          startedAt: paidAt,
          currentPeriodEnd: base,
        },
        update: { plan: plan.code, status: 'ACTIVE', currentPeriodEnd: base, canceledAt: null },
      }),
    ]);
    this.logger.log(`Order ${order.reference} paid: ${plan.code} active until ${base.toISOString()}`);
    await this.referrals.settlePaidOrder(order).catch((error: Error) => {
      this.logger.warn(`Referral reward for order ${order.reference} failed: ${error.message}`);
    });
    this.welcomeTask = this.sendWelcome(order, payment, plan, base).catch((error: Error) => {
      this.logger.error(`Welcome e-mail for order ${order.reference} failed: ${error.message}`);
    });
    void this.reportPurchase(order, plan.code, plan.name);
  }

  private async creditTraffic(order: Order, payment: Payment): Promise<void> {
    await this.prisma.order.update({ where: { id: order.id }, data: { status: 'PAID', paidAt: payment.receivedAt } });
    const balance = await this.ledger.earn(order.userId, 'PURCHASE', order.creditCents, {
      orderId: order.id,
      note: order.reference,
    });
    this.logger.log(
      `Order ${order.reference} paid: ${formatBrl(order.creditCents)} of traffic credit, balance ${balance.availableLabel}`,
    );
    void this.reportPurchase(order, 'TRAFFIC_CREDIT', 'Credito de trafego');
    this.welcomeTask = this.sendCreditReceipt(order, payment, balance.availableLabel).catch((error: Error) => {
      this.logger.error(`Credit e-mail for order ${order.reference} failed: ${error.message}`);
    });
  }

  private async sendCreditReceipt(order: Order, payment: Payment, balanceLabel: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: order.userId },
      select: { email: true, name: true },
    });
    if (!user?.email) return;
    const reach = estimatedReach(order.creditCents, this.env.trafficReachPerBrl);
    const sent = await this.mail.send({
      ...buildCreditMail({
        to: user.email,
        firstName: user.name?.trim().split(/\s+/)[0] ?? null,
        creditCents: order.creditCents,
        balanceLabel,
        reachPeople: reach > 0 ? reach : null,
        dashboardUrl: `${this.env.publicUrl}/app`,
        campaignsUrl: `${this.env.publicUrl}/app/campanhas`,
        receipt: {
          reference: order.reference,
          payerName: payment.payerName ?? order.payerName,
          bank: this.env.pix.bank,
          paidAt: payment.receivedAt,
          document: payment.payerDocument,
        },
      }),
      reference: order.reference,
    });
    if (!sent) this.logger.error(`Credit e-mail for order ${order.reference} was not delivered`);
  }

  private async reportPurchase(order: Order, itemId: string, itemName: string): Promise<void> {
    if (!order.gaClientId) return;
    await this.ga4
      .purchase({
        clientId: order.gaClientId,
        transactionId: order.reference,
        valueCents: order.amountCents,
        itemId,
        itemName,
      })
      .catch((error: Error) => {
        this.logger.warn(`GA4 purchase for order ${order.reference} failed: ${error.message}`);
        return false;
      });
  }

  private async sendWelcome(order: Order, payment: Payment, plan: PlanDefinition, renewsAt: Date): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: order.userId },
      select: { email: true, name: true, profile: { select: { username: true } } },
    });
    if (!user) return;
    const sent = await this.mail.send({
      ...buildWelcomeMail({
        to: user.email,
        firstName: user.name?.trim().split(/\s+/)[0] ?? null,
        planName: plan.name,
        planPeriodLabel: plan.periodLabel,
        amountCents: order.amountCents,
        renewsAt,
        pageUrl: user.profile ? `${this.env.publicUrl}/${user.profile.username}` : null,
        dashboardUrl: `${this.env.publicUrl}/app`,
        receipt: {
          reference: order.reference,
          payerName: payment.payerName ?? order.payerName,
          bank: this.env.pix.bank,
          paidAt: payment.receivedAt,
          document: payment.payerDocument,
        },
      }),
      reference: order.reference,
    });
    if (!sent) this.logger.error(`Welcome e-mail for order ${order.reference} was not delivered`);
  }

  private async settle(subscription: Subscription): Promise<Subscription> {
    const active = subscription.status === 'ACTIVE' || subscription.status === 'TRIALING';
    if (!active || subscription.currentPeriodEnd > new Date()) return subscription;
    return this.prisma.subscription.update({ where: { id: subscription.id }, data: { status: 'EXPIRED' } });
  }

  async expireDueSubscriptions(now = new Date(), limit = SUBSCRIPTION_SWEEP_LIMIT): Promise<number> {
    const due = await this.prisma.subscription.findMany({
      where: { status: { in: ['TRIALING', 'ACTIVE'] }, currentPeriodEnd: { lte: now } },
      orderBy: { currentPeriodEnd: 'asc' },
      take: limit,
      select: { id: true },
    });
    if (due.length === 0) return 0;
    const { count } = await this.prisma.subscription.updateMany({
      where: { id: { in: due.map((row) => row.id) }, status: { in: ['TRIALING', 'ACTIVE'] } },
      data: { status: 'EXPIRED' },
    });
    return count;
  }

  private async expireIfNeeded(order: Order): Promise<Order> {
    if (order.status !== 'AWAITING_PAYMENT' || order.expiresAt > new Date()) return order;
    return this.prisma.order.update({ where: { id: order.id }, data: { status: 'EXPIRED' } });
  }

  private async nextReference(): Promise<string> {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const code = Array.from(randomBytes(6), (byte) => REFERENCE_ALPHABET[byte % REFERENCE_ALPHABET.length]).join('');
      const reference = `LG-${code}`;
      const taken = await this.prisma.order.findUnique({ where: { reference }, select: { id: true } });
      if (!taken) return reference;
    }
    throw new BadRequestException('Could not allocate a payment reference, try again');
  }

  private view(subscription: Subscription): SubscriptionView {
    const plan = this.plan(subscription.plan);
    const expired = subscription.status === 'EXPIRED' || subscription.status === 'CANCELED';
    return {
      plan: subscription.plan,
      planName: plan.name,
      status: subscription.status,
      startedAt: subscription.startedAt.toISOString(),
      currentPeriodEnd: subscription.currentPeriodEnd.toISOString(),
      daysLeft: Math.max(0, Math.ceil((subscription.currentPeriodEnd.getTime() - Date.now()) / DAY_MS)),
      trialUsed: subscription.trialUsedAt !== null,
      entitlements: expired
        ? { maxLinks: 0, aiTrailers: false, customBackground: false, customDomain: false, prioritySupport: false }
        : plan.entitlements,
    };
  }

  private pixCode(order: Order): string | null {
    const { key, receiver, city, postalCode } = this.env.pix;
    if (!key || !receiver) return null;
    return buildPixCode({
      key,
      receiverName: receiver,
      city,
      postalCode,
      amountCents: order.amountCents,
      txid: order.reference,
    });
  }

  private orderView(order: Order): OrderView {
    return {
      id: order.id,
      reference: order.reference,
      kind: order.kind,
      plan: order.plan,
      planName: order.plan ? this.plan(order.plan).name : formatBrl(order.creditCents),
      creditCents: order.creditCents,
      amountCents: order.amountCents,
      amountLabel: formatBrl(order.amountCents),
      payerName: order.payerName,
      status: order.status,
      expiresAt: order.expiresAt.toISOString(),
      paidAt: order.paidAt?.toISOString() ?? null,
      createdAt: order.createdAt.toISOString(),
    };
  }

  private checkoutView(order: Order) {
    return {
      order: this.orderView(order),
      instructions: {
        method: 'PIX' as const,
        bank: this.env.pix.bank,
        key: this.env.pix.key,
        receiver: this.env.pix.receiver,
        brcode: this.pixCode(order),
        amountCents: order.amountCents,
        amountLabel: formatBrl(order.amountCents),
        payerName: order.payerName,
        reference: order.reference,
        expiresAt: order.expiresAt.toISOString(),
        windowMinutes: this.env.payments.matchWindowMinutes,
        planName: order.plan ? this.plan(order.plan).name : formatBrl(order.creditCents),
        kind: order.kind,
      },
    };
  }
}
