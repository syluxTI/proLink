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
import { MailService } from '../mail/mail.service.js';
import { PaymentsPulse } from '../payments/payments.pulse.js';
import { buildWelcomeMail } from '../mail/templates/welcome.js';
import { formatBrl, planCatalog, type PlanDefinition, type PlanEntitlements } from './plans.js';
import { payerKey } from './payer-name.js';
import { buildPixCode } from './pix-brcode.js';
import type { CheckoutDto } from './dto/billing.dto.js';
import type { Order, Payment, Subscription } from '../generated/prisma/client.js';
import type { PlanCode, SubscriptionStatus } from '../generated/prisma/enums.js';

const REFERENCE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const DAY_MS = 86_400_000;
const ORDER_STATUS_SWEEP_TIMEOUT_MS = 2_500;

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
  plan: PlanCode;
  planName: string;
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
  ) {}

  get plans(): PlanDefinition[] {
    return planCatalog({ trialDays: this.env.trialDays, annualTrafficBudgetCents: this.env.annualTrafficBudgetCents });
  }

  plan(code: PlanCode): PlanDefinition {
    const found = this.plans.find((p) => p.code === code);
    if (!found) throw new NotFoundException(`Unknown plan ${code}`);
    return found;
  }

  catalog() {
    return {
      plans: this.plans,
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
      pending: pending ? this.checkoutView(pending, this.plan(pending.plan)) : null,
      history: history.map((order) => this.orderView(order)),
      ...this.catalog(),
    };
  }

  async ensure(userId: string): Promise<Subscription> {
    const existing = await this.prisma.subscription.findUnique({ where: { userId } });
    if (existing) return this.settle(existing);

    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { createdAt: true } });
    if (!user) throw new NotFoundException('User not found');
    const startedAt = user.createdAt;
    const created = await this.prisma.subscription.create({
      data: {
        userId,
        plan: 'FREE_TRIAL',
        status: 'TRIALING',
        startedAt,
        trialUsedAt: startedAt,
        currentPeriodEnd: new Date(startedAt.getTime() + this.env.trialDays * DAY_MS),
      },
    });
    return this.settle(created);
  }

  async checkout(userId: string, dto: CheckoutDto) {
    const plan = this.plan(dto.plan);
    if (plan.priceCents <= 0) throw new BadRequestException('This plan does not require a payment');
    if (!this.env.pix.key || !this.env.pix.receiver) {
      throw new BadRequestException('A chave Pix de recebimento ainda não foi configurada.');
    }
    await this.ensure(userId);

    const open = await this.prisma.order.findFirst({
      where: { userId, status: 'AWAITING_PAYMENT', expiresAt: { gt: new Date() } },
    });
    if (open) {
      if (open.plan === plan.code) return this.checkoutView(open, plan);
      await this.prisma.order.update({ where: { id: open.id }, data: { status: 'CANCELED' } });
    }

    const order = await this.prisma.order.create({
      data: {
        reference: await this.nextReference(),
        userId,
        plan: plan.code,
        amountCents: plan.priceCents,
        payerName: dto.payerName,
        payerKey: payerKey(dto.payerName),
        status: 'AWAITING_PAYMENT',
        expiresAt: new Date(Date.now() + this.env.payments.matchWindowMinutes * 60_000),
      },
    });
    this.logger.log(`Order ${order.reference} opened for plan ${plan.code} (${formatBrl(plan.priceCents)})`);
    void this.pulse.ping('checkout');
    return this.checkoutView(order, plan);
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
      return { maxLinks: 0, aiTrailers: false, customBackground: false, customDomain: false, prioritySupport: false, paidTrafficBudgetCents: 0 };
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
    const plan = this.plan(order.plan);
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
    this.welcomeTask = this.sendWelcome(order, payment, plan, base).catch((error: Error) => {
      this.logger.warn(`Welcome e-mail for order ${order.reference} failed: ${error.message}`);
    });
  }

  private async sendWelcome(order: Order, payment: Payment, plan: PlanDefinition, renewsAt: Date): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: order.userId },
      select: { email: true, name: true, profile: { select: { username: true } } },
    });
    if (!user) return;
    const sent = await this.mail.send(
      buildWelcomeMail({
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
    );
    if (!sent) this.logger.warn(`Welcome e-mail for order ${order.reference} was not delivered`);
  }

  private async settle(subscription: Subscription): Promise<Subscription> {
    const active = subscription.status === 'ACTIVE' || subscription.status === 'TRIALING';
    if (!active || subscription.currentPeriodEnd > new Date()) return subscription;
    return this.prisma.subscription.update({ where: { id: subscription.id }, data: { status: 'EXPIRED' } });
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
        ? { maxLinks: 0, aiTrailers: false, customBackground: false, customDomain: false, prioritySupport: false, paidTrafficBudgetCents: 0 }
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
      plan: order.plan,
      planName: this.plan(order.plan).name,
      amountCents: order.amountCents,
      amountLabel: formatBrl(order.amountCents),
      payerName: order.payerName,
      status: order.status,
      expiresAt: order.expiresAt.toISOString(),
      paidAt: order.paidAt?.toISOString() ?? null,
      createdAt: order.createdAt.toISOString(),
    };
  }

  private checkoutView(order: Order, plan: PlanDefinition) {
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
        planName: plan.name,
      },
    };
  }
}
