import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EntitlementsService, type Capability } from '../../core/entitlements/entitlements.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocalizedRoutes } from '../../core/i18n/localized-routes';

@Component({
  selector: 'app-premium-gate',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  host: {
    '[class.locked]': 'locked()',
  },
  template: `
    <div class="vault" [attr.inert]="locked() ? '' : null" [attr.aria-hidden]="locked() ? 'true' : null">
      <ng-content />
    </div>

    @if (locked()) {
      <div class="veil" role="group" [attr.aria-label]="t('premium.gate.aria')">
        <div class="note liquid-glass rich">
          <p class="eyebrow">{{ t('premium.gate.eyebrow') }}</p>
          <p class="message">{{ t('premium.gate.message') }}</p>
          <a class="btn btn-primary btn-sm" [routerLink]="plansPath()">{{ t('premium.gate.cta') }}</a>
        </div>
      </div>
    }
  `,
  styleUrl: './premium-gate.scss',
})
export class PremiumGate {
  readonly capability = input<Capability>('VISUAL_EDITING');
  readonly force = input<boolean | null>(null);

  private readonly entitlements = inject(EntitlementsService);
  private readonly urls = inject(LocalizedRoutes);
  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly locked = computed(() => this.force() ?? this.entitlements.locked(this.capability()));
  readonly plansPath = computed(() => this.urls.plans());

  constructor() {
    void this.entitlements.ensure();
  }
}
