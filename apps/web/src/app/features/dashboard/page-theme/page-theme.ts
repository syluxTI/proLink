import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { ThemeService } from '../../../core/theme/theme';
import type { Theme } from '../../../core/api/api.types';

@Component({
  selector: 'app-page-theme',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="theme-row">
      <span class="side">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="dark() ? moon : sun" fill="currentColor" /></svg>
        <span>{{ t('dashboard.profile.theme') }}</span>
      </span>
      <span class="switch">
        <input type="checkbox" [checked]="dark()" (change)="pick.emit($any($event.target).checked ? 'DARK' : 'LIGHT')" [attr.aria-label]="t('dashboard.profile.theme')" />
        <span></span>
      </span>
    </label>
  `,
  styleUrl: './page-theme.scss',
})
export class PageTheme {
  readonly value = input<Theme>('SYSTEM');
  readonly pick = output<Theme>();

  readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;
  private readonly themeService = inject(ThemeService);

  readonly dark = computed(() => {
    const value = this.value();
    if (value === 'DARK') return true;
    if (value === 'LIGHT') return false;
    return this.themeService.resolved() === 'dark';
  });

  readonly sun = 'M12 7.2a4.8 4.8 0 110 9.6 4.8 4.8 0 010-9.6zM12 2a1 1 0 011 1v1.6a1 1 0 01-2 0V3a1 1 0 011-1zm0 16.4a1 1 0 011 1V21a1 1 0 01-2 0v-1.6a1 1 0 011-1zM21 11a1 1 0 010 2h-1.6a1 1 0 010-2H21zM4.6 11a1 1 0 010 2H3a1 1 0 010-2h1.6zm13.7-6.3a1 1 0 011.4 1.4l-1.1 1.1a1 1 0 01-1.4-1.4l1.1-1.1zM6.4 16.6a1 1 0 011.4 1.4l-1.1 1.1a1 1 0 01-1.4-1.4l1.1-1.1zm11.9 1.4a1 1 0 01-1.4 1.4l-1.1-1.1a1 1 0 011.4-1.4l1.1 1.1zM7.8 6.1a1 1 0 01-1.4 1.4L5.3 6.4a1 1 0 011.4-1.4l1.1 1.1z';
  readonly moon = 'M20 14.4A8.4 8.4 0 019.6 4 8.8 8.8 0 1020 14.4z';
}
