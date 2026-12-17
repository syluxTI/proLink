import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { BillingService } from '../../core/api/billing.service';
import type { Plan, PlanCatalog } from '../../core/api/billing.types';
import { ApiErrorService } from '../../core/api/api-errors';
import { PlanTextService } from '../../core/api/plan-text';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TopNav } from '../../shared/top-nav/top-nav';
import { Texture } from '../../shared/texture/texture';
import { AuroraScene } from '../../shared/scene/aurora-scene';
import { MagneticDirective } from '../../shared/motion/magnetic.directive';
import { RevealDirective } from '../../shared/motion/reveal.directive';
import { ThemeService } from '../../core/theme/theme';

@Component({
  selector: 'app-plans',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TopNav, Texture, AuroraScene, MagneticDirective, RevealDirective],
  templateUrl: './plans.html',
  styleUrl: './plans.scss',
})
export class Plans {
  private readonly themeService = inject(ThemeService);
  readonly auroraAccent = computed(() => (this.themeService.resolved() === 'light' ? '#0D0D0C' : '#F0EEE6'));

  private readonly billing = inject(BillingService);
  private readonly router = inject(Router);
  private readonly errors = inject(ApiErrorService);
  readonly auth = inject(AuthService);
  readonly planText = inject(PlanTextService);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;
  readonly year = String(new Date().getFullYear());

  readonly catalog = signal<PlanCatalog | null>(null);
  readonly error = signal<string | null>(null);

  readonly plans = computed(() => this.catalog()?.plans ?? []);
  readonly trialDays = computed(() => this.plans().find((plan) => plan.code === 'FREE_TRIAL')?.durationDays ?? 30);
  readonly howSteps = computed(() =>
    [1, 2, 3].map((step) => ({
      index: String(step).padStart(2, '0'),
      title: this.t(`plans.how.step${step}.title`),
      text: this.t(`plans.how.step${step}.text`),
    })),
  );
  readonly annualSaving = computed(() => {
    const monthly = this.plans().find((p) => p.code === 'MONTHLY');
    const annual = this.plans().find((p) => p.code === 'ANNUAL');
    if (!monthly || !annual) return null;
    const full = monthly.priceCents * 12;
    return full > annual.priceCents ? this.i18n.formatCurrency(full - annual.priceCents) : null;
  });

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.catalog.set(await this.billing.catalog());
    } catch (error) {
      this.error.set(this.errors.message(error, 'plans.error'));
    }
  }

  price(plan: Plan): string {
    return this.i18n.formatCurrency(plan.priceCents);
  }

  monthlyEquivalent(plan: Plan): string | null {
    if (plan.period !== 'YEAR') return null;
    return this.t('plans.monthlyEquivalent', { amount: this.i18n.formatCurrency(Math.round(plan.priceCents / 12)) });
  }

  ctaLabel(plan: Plan): string {
    if (plan.priceCents === 0) return this.t('plans.cta.free');
    if (!this.auth.isAuthenticated()) return this.t('plans.cta.loginSubscribe');
    return this.t('plans.cta.subscribe', { plan: this.planText.name(plan.code, plan.name) });
  }

  async choose(plan: Plan): Promise<void> {
    if (!this.auth.isAuthenticated()) {
      await this.router.navigate(['/entrar'], { queryParams: { next: `/app/assinatura?plano=${plan.code}` } });
      return;
    }
    if (plan.priceCents === 0) {
      await this.router.navigateByUrl('/app');
      return;
    }
    await this.router.navigate(['/app/assinatura'], { queryParams: { plano: plan.code } });
  }
}
