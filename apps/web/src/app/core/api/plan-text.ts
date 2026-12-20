import { Injectable, inject } from '@angular/core';
import { I18nService } from '../i18n/i18n.service';
import type { Plan, PlanCode } from './billing.types';

const KNOWN_CODES: PlanCode[] = ['FREE_TRIAL', 'MONTHLY', 'ANNUAL'];
const INSTALLMENTS = 12;

@Injectable({ providedIn: 'root' })
export class PlanTextService {
  private readonly i18n = inject(I18nService);

  name(code: PlanCode, fallback = ''): string {
    return this.known(code) ? this.i18n.t(`plan.${code}.name`) : fallback;
  }

  tagline(plan: Plan): string {
    return this.known(plan.code) ? this.i18n.t(`plan.${plan.code}.tagline`) : plan.tagline;
  }

  period(plan: Plan): string {
    if (!this.known(plan.code)) return plan.periodLabel;
    return this.i18n.t(`plan.${plan.code}.period`, { days: plan.durationDays });
  }

  features(plan: Plan): string[] {
    if (!this.known(plan.code)) return plan.features;
    const amount = this.amount(plan.referralRewardCents);
    return [1, 2, 3, 4].map((index) => this.i18n.t(`plan.${plan.code}.feature${index}`, { amount }));
  }

  amount(cents: number): string {
    return this.i18n.formatCurrency(cents);
  }

  headlineAmount(plan: Plan): string {
    if (plan.period !== 'YEAR') return this.amount(plan.priceCents);
    return this.amount(Math.round(plan.priceCents / INSTALLMENTS));
  }

  headlineSuffix(plan: Plan): string | null {
    return plan.period === 'YEAR' ? this.i18n.t('price.times', { count: INSTALLMENTS }) : null;
  }

  totalCaption(plan: Plan): string | null {
    return plan.period === 'YEAR' ? this.i18n.t('price.yearTotal', { amount: this.amount(plan.priceCents) }) : null;
  }

  private known(code: PlanCode): boolean {
    return KNOWN_CODES.includes(code);
  }
}
