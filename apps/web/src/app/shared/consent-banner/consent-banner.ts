import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ConsentService, type ConsentCategory, type ConsentChoice } from '../../core/consent/consent.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocalizedRoutes } from '../../core/i18n/localized-routes';
import { ToastService } from '../toast/toast';

interface CategoryOption {
  id: ConsentCategory;
  labelKey: string;
  textKey: string;
}

@Component({
  selector: 'app-consent-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  host: {
    '(document:keydown.escape)': 'dismissPanel()',
  },
  template: `
    @if (open()) {
      <section class="bar glass" role="dialog" [attr.aria-label]="t('consent.aria')" [attr.aria-modal]="false">
        <div class="copy">
          <h2>{{ t('consent.title') }}</h2>
          <p class="text">{{ t('consent.text') }}</p>
          <a class="policy" [routerLink]="urls.privacy()">{{ t('consent.policy') }}</a>
        </div>

        @if (detail()) {
          <div class="cats">
            <div class="cat">
              <div class="cat-top">
                <span class="name">{{ t('consent.necessary') }}</span>
                <span class="locked micro">{{ t('consent.always') }}</span>
              </div>
              <p class="hint">{{ t('consent.necessaryText') }}</p>
            </div>
            @for (option of categories; track option.id) {
              <div class="cat">
                <div class="cat-top">
                  <span class="name" [id]="'consent-' + option.id">{{ t(option.labelKey) }}</span>
                  <button
                    type="button"
                    class="switch"
                    role="switch"
                    [attr.aria-checked]="isOn(option.id)"
                    [attr.aria-labelledby]="'consent-' + option.id"
                    (click)="toggle(option.id)"
                  ></button>
                </div>
                <p class="hint">{{ t(option.textKey) }}</p>
              </div>
            }
          </div>
        }

        <div class="actions">
          @if (detail()) {
            <button type="button" class="btn btn-primary btn-sm" (click)="saveDraft()">{{ t('consent.save') }}</button>
            <button type="button" class="btn btn-secondary btn-sm" (click)="rejectAll()">{{ t('consent.rejectAll') }}</button>
            <button type="button" class="btn btn-ghost btn-sm" (click)="detail.set(false)">{{ t('consent.back') }}</button>
          } @else {
            <button type="button" class="btn btn-primary btn-sm" (click)="acceptAll()">{{ t('consent.acceptAll') }}</button>
            <button type="button" class="btn btn-secondary btn-sm" (click)="rejectAll()">{{ t('consent.rejectAll') }}</button>
            <button type="button" class="btn btn-ghost btn-sm" (click)="openDetail()">{{ t('consent.customize') }}</button>
          }
        </div>

        <p class="legal micro">{{ t('consent.legal') }}</p>
      </section>
    } @else {
      <button type="button" class="handle" [attr.aria-label]="t('consent.manage')" [title]="t('consent.manage')" (click)="manage()">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 3l7 3v5.4c0 4.3-2.9 8.2-7 9.6-4.1-1.4-7-5.3-7-9.6V6l7-3z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linejoin="round"
          />
          <path d="M9 12.2l2.1 2.1L15 10.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    .bar {
      position: fixed;
      z-index: 900;
      inset-inline: 0;
      bottom: 0;
      margin-inline: auto;
      margin-bottom: max(14px, env(safe-area-inset-bottom));
      width: min(680px, 100% - 24px);
      max-height: min(82svh, 760px);
      overflow-y: auto;
      overscroll-behavior: contain;
      border-radius: var(--radius-l);
      padding: 22px 24px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      animation: consent-in 0.5s var(--ease) both;
    }
    .copy {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .copy h2 {
      font-size: clamp(19px, 2.4vw, 23px);
      font-weight: 200;
      letter-spacing: -0.03em;
      line-height: 1.15;
      color: var(--text);
    }
    .text {
      font-size: 13.5px;
      line-height: 1.62;
      color: var(--text-2);
      max-width: 58ch;
    }
    .policy {
      align-self: flex-start;
      font-size: 12.5px;
      color: var(--text-2);
      box-shadow: inset 0 -1px 0 var(--border-strong);
      transition: color 0.35s var(--ease), box-shadow 0.35s var(--ease);
    }
    .policy:hover {
      color: var(--text);
      box-shadow: inset 0 -1px 0 var(--text);
    }
    .cats {
      display: flex;
      flex-direction: column;
      gap: 2px;
      border-radius: var(--radius-m);
      background: var(--surface-2);
      padding: 4px;
    }
    .cat {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 12px 14px;
      border-radius: var(--radius-s);
    }
    .cat-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
    }
    .name {
      font-size: 13.5px;
      font-weight: 500;
      color: var(--text);
    }
    .locked {
      color: var(--text-3);
    }
    .hint {
      font-size: 12.5px;
      line-height: 1.55;
      color: var(--text-3);
      max-width: 54ch;
    }
    .switch {
      position: relative;
      flex: 0 0 auto;
      width: 44px;
      height: 26px;
      border-radius: var(--radius-pill);
      background: var(--surface-3);
      box-shadow: inset 0 1px 3px rgba(var(--shadow-rgb), 0.22);
      transition: background 0.35s var(--ease);
    }
    .switch::after {
      content: '';
      position: absolute;
      top: 3px;
      inset-inline-start: 3px;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background: var(--text-3);
      transition: inset-inline-start 0.35s var(--ease), background 0.35s var(--ease);
    }
    .switch[aria-checked='true'] {
      background: var(--text);
    }
    .switch[aria-checked='true']::after {
      inset-inline-start: 21px;
      background: var(--accent-contrast);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }
    .legal {
      line-height: 1.7;
      letter-spacing: 0.1em;
      color: var(--text-3);
    }
    .handle {
      position: fixed;
      z-index: 60;
      inset-inline-start: clamp(14px, 2.4vw, 26px);
      bottom: max(14px, env(safe-area-inset-bottom));
      display: inline-grid;
      place-items: center;
      width: 38px;
      height: 38px;
      border-radius: var(--radius-pill);
      background: var(--glass);
      backdrop-filter: blur(26px) saturate(180%);
      -webkit-backdrop-filter: blur(26px) saturate(180%);
      box-shadow: var(--edge-soft), inset 0 1px 0 var(--film-edge), var(--shadow-s);
      color: var(--text-3);
      opacity: 0.7;
      transition: color 0.35s var(--ease), opacity 0.35s var(--ease);
    }
    .handle:hover {
      color: var(--text);
      opacity: 1;
    }
    .handle svg {
      width: 17px;
      height: 17px;
      display: block;
    }
    @keyframes consent-in {
      from {
        opacity: 0;
        transform: translateY(18px) scale(0.98);
      }
      to {
        opacity: 1;
        transform: none;
      }
    }
    @media (max-width: 900px) {
      .bar {
        width: min(680px, 100% - 18px);
        padding: 18px 18px 20px;
        gap: 14px;
      }
      .actions {
        flex-direction: column;
        align-items: stretch;
        gap: 8px;
      }
      .actions .btn {
        width: 100%;
      }
      .handle {
        inset-inline-start: 12px;
        bottom: max(12px, env(safe-area-inset-bottom));
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .bar {
        animation: none;
      }
    }
  `,
})
export class ConsentBanner {
  private readonly i18n = inject(I18nService);
  private readonly toasts = inject(ToastService);
  readonly consent = inject(ConsentService);
  readonly urls = inject(LocalizedRoutes);
  readonly t = this.i18n.t;

  readonly categories: CategoryOption[] = [
    { id: 'analytics', labelKey: 'consent.analytics', textKey: 'consent.analyticsText' },
    { id: 'ads', labelKey: 'consent.ads', textKey: 'consent.adsText' },
  ];

  readonly detail = signal(false);
  readonly draft = signal<ConsentChoice>({ analytics: false, ads: false });
  readonly open = computed(() => !this.consent.decided() || this.consent.panelOpen());

  isOn(category: ConsentCategory): boolean {
    return category === 'analytics' ? this.draft().analytics : this.draft().ads;
  }

  toggle(category: ConsentCategory): void {
    this.draft.update((value) =>
      category === 'analytics' ? { ...value, analytics: !value.analytics } : { ...value, ads: !value.ads },
    );
  }

  openDetail(): void {
    this.draft.set({ ...this.consent.choice() });
    this.detail.set(true);
  }

  manage(): void {
    this.openDetail();
    this.consent.openPreferences();
  }

  dismissPanel(): void {
    if (!this.consent.decided()) return;
    this.detail.set(false);
    this.consent.closePreferences();
  }

  acceptAll(): void {
    this.consent.acceptAll();
    this.detail.set(false);
    this.toasts.success(this.t('consent.saved'));
  }

  rejectAll(): void {
    this.consent.rejectAll();
    this.detail.set(false);
    this.toasts.success(this.t('consent.saved'));
  }

  saveDraft(): void {
    this.consent.save(this.draft());
    this.detail.set(false);
    this.toasts.success(this.t('consent.saved'));
  }
}
