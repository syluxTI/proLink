import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BillingService } from './billing.service.js';
import {
  accessReason,
  featureMatrix,
  isPremiumFeature,
  LOCKED_LIMITS,
  type AccessState,
  type AccessView,
  type Feature,
} from './entitlements.js';
import type { Subscription } from '../generated/prisma/client.js';

const DAY_MS = 86_400_000;

@Injectable()
export class EntitlementsService {
  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly prisma: PrismaService,
    private readonly billing: BillingService,
  ) {}

  async state(userId: string): Promise<AccessView> {
    const subscription = await this.billing.ensure(userId);
    const now = Date.now();
    const withinPeriod = subscription.currentPeriodEnd.getTime() > now;
    const active = subscription.status === 'ACTIVE' && withinPeriod;
    const trialing = subscription.status === 'TRIALING' && withinPeriod;
    const premium = active || trialing;
    const state: AccessState = active
      ? 'SUBSCRIPTION_ACTIVE'
      : trialing
        ? 'TRIAL_ACTIVE'
        : await this.blockedState(userId, subscription);
    const limits = premium ? this.billing.plan(subscription.plan).entitlements : LOCKED_LIMITS;

    return {
      state,
      premium,
      plan: subscription.plan,
      planName: this.billing.plan(subscription.plan).name,
      status: subscription.status,
      startedAt: subscription.startedAt.toISOString(),
      currentPeriodEnd: subscription.currentPeriodEnd.toISOString(),
      daysLeft: Math.max(0, Math.ceil((subscription.currentPeriodEnd.getTime() - now) / DAY_MS)),
      trialUsed: subscription.trialUsedAt !== null,
      trialDays: this.env.trialDays,
      features: featureMatrix(premium, limits),
      limits,
      reason: accessReason(state),
    };
  }

  async can(userId: string, feature: Feature): Promise<boolean> {
    if (!isPremiumFeature(feature)) return true;
    const access = await this.state(userId);
    return access.features[feature];
  }

  async assert(userId: string, feature: Feature): Promise<void> {
    if (!isPremiumFeature(feature)) return;
    const access = await this.state(userId);
    if (access.features[feature]) return;
    throw new ForbiddenException(
      access.reason ?? 'Assine um plano ativo para usar os recursos premium.',
    );
  }

  private async blockedState(userId: string, subscription: Subscription): Promise<AccessState> {
    if (subscription.status === 'CANCELED' || subscription.canceledAt !== null) return 'CANCELED';

    const latest = await this.prisma.order.findFirst({
      where: { userId, kind: 'PLAN' },
      orderBy: { createdAt: 'desc' },
    });
    if (latest && latest.status === 'AWAITING_PAYMENT' && latest.expiresAt.getTime() > Date.now()) {
      return 'PAYMENT_PENDING';
    }
    if (latest && (latest.status === 'EXPIRED' || latest.status === 'CANCELED')) return 'PAYMENT_REJECTED';
    if (subscription.plan === 'FREE_TRIAL') return 'TRIAL_EXPIRED';
    return 'EXPIRED';
  }
}
