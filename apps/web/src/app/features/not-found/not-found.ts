import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocalizedRoutes } from '../../core/i18n/localized-routes';
import { Texture } from '../../shared/texture/texture';

@Component({
  selector: 'app-not-found',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Texture],
  template: `
    <main class="page">
      <app-texture />
      <p class="eyebrow">{{ t('notFound.eyebrow') }}</p>
      <h1>{{ t('notFound.title') }}</h1>
      <p class="muted">{{ t('notFound.text') }}</p>
      <div class="row">
        <a routerLink="/" class="btn btn-secondary">{{ t('common.home') }}</a>
        <a [routerLink]="urls.login()" class="btn btn-primary">{{ t('notFound.create') }}</a>
      </div>
    </main>
  `,
  styles: `
    .page {
      position: relative;
      min-height: 100dvh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      gap: 14px;
      padding: 24px;
      background: radial-gradient(120% 90% at 50% 50%, rgba(var(--fg-rgb), 0.05) 0%, transparent 60%);
    }
    .eyebrow::before {
      background: var(--hot);
    }
    h1 {
      font-size: clamp(34px, 5.6vw, 78px);
      font-weight: 200;
      letter-spacing: -0.045em;
      line-height: 0.98;
    }
    .muted {
      font-size: 14px;
      max-width: 46ch;
    }
    .row {
      display: flex;
      gap: 10px;
      margin-top: 18px;
    }
  `,
})
export class NotFound {
  readonly urls = inject(LocalizedRoutes);
  readonly t = inject(I18nService).t;
}
