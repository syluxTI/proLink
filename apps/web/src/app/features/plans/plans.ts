import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { BillingService } from '../../core/api/billing.service';
import { formatBrl, type Plan, type PlanCatalog } from '../../core/api/billing.types';
import { errorMessage } from '../../core/api/api.types';
import { AuthService } from '../../core/auth/auth.service';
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
  readonly auth = inject(AuthService);

  readonly catalog = signal<PlanCatalog | null>(null);
  readonly error = signal<string | null>(null);

  readonly plans = computed(() => this.catalog()?.plans ?? []);
  readonly annualSaving = computed(() => {
    const monthly = this.plans().find((p) => p.code === 'MONTHLY');
    const annual = this.plans().find((p) => p.code === 'ANNUAL');
    if (!monthly || !annual) return null;
    const full = monthly.priceCents * 12;
    return full > annual.priceCents ? formatBrl(full - annual.priceCents) : null;
  });

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.catalog.set(await this.billing.catalog());
    } catch (error) {
      this.error.set(errorMessage(error, 'Não foi possível carregar os planos agora.'));
    }
  }

  price(plan: Plan): string {
    return plan.priceCents === 0 ? 'R$ 0,00' : formatBrl(plan.priceCents);
  }

  monthlyEquivalent(plan: Plan): string | null {
    return plan.period === 'YEAR' ? `${formatBrl(Math.round(plan.priceCents / 12))} por mês` : null;
  }

  ctaLabel(plan: Plan): string {
    if (plan.priceCents === 0) return 'Começar grátis';
    return this.auth.isAuthenticated() ? `Assinar ${plan.name.toLowerCase()}` : 'Entrar e assinar';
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
