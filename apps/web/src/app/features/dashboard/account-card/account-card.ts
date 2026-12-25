import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { ImagePicker } from '../../../shared/image-picker/image-picker';

@Component({
  selector: 'app-account-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ImagePicker],
  template: `
    <section class="card identity">
      <div class="avatar-wrap">
        <button
          type="button"
          class="avatar-btn"
          [attr.aria-expanded]="menuOpen()"
          [attr.aria-label]="t('account.avatar.aria')"
          (click)="menuOpen.set(!menuOpen())"
        >
          @if (avatarUrl()) {
            <img class="avatar" [src]="avatarUrl()" alt="" referrerpolicy="no-referrer" />
          } @else {
            <span class="avatar initials" aria-hidden="true">{{ initials() }}</span>
          }
          <span class="avatar-ring" aria-hidden="true"></span>
        </button>

        @if (menuOpen()) {
          <button type="button" class="menu-scrim" tabindex="-1" [attr.aria-label]="t('common.close')" (click)="menuOpen.set(false)"></button>
          <div class="avatar-menu" role="menu">
            <button type="button" role="menuitem" (click)="openViewer()">{{ t('account.avatar.view') }}</button>
            <span class="sep" aria-hidden="true"></span>
            <button type="button" role="menuitem" (click)="openEditor()">{{ t('account.avatar.edit') }}</button>
          </div>
        }
      </div>

      <div class="identity-text">
        <p class="eyebrow">{{ t('account.eyebrow') }}</p>
        <h2>{{ displayName() || t('account.fallbackName') }}</h2>
        <span class="muted">{{ email() }}</span>
      </div>
    </section>

    @if (viewerOpen()) {
      <div class="avatar-modal viewer" role="dialog" aria-modal="true" [attr.aria-label]="t('account.avatar.view')">
        <button type="button" class="modal-scrim" [attr.aria-label]="t('common.close')" (click)="viewerOpen.set(false)"></button>
        <figure class="shot">
          @if (avatarUrl()) {
            <img [src]="avatarUrl()" alt="" referrerpolicy="no-referrer" />
          } @else {
            <span class="avatar initials big" aria-hidden="true">{{ initials() }}</span>
          }
          <figcaption>{{ displayName() || t('account.fallbackName') }}</figcaption>
        </figure>
      </div>
    }

    @if (editorOpen()) {
      <div class="avatar-modal" role="dialog" aria-modal="true" [attr.aria-label]="t('account.avatar.edit')">
        <button type="button" class="modal-scrim" [attr.aria-label]="t('common.close')" (click)="editorOpen.set(false)"></button>
        <div class="sheet card">
          <header class="sheet-head">
            <h3>{{ t('account.avatar.title') }}</h3>
            <button type="button" class="close" [attr.aria-label]="t('common.close')" (click)="editorOpen.set(false)">
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
              </svg>
            </button>
          </header>
          <app-image-picker
            kind="avatar"
            shape="round"
            [placeholder]="t('dashboard.profile.avatarPlaceholder')"
            [value]="avatarUrl()"
            (valueChange)="avatarChange.emit($event)"
          />
          <p class="micro soft">{{ t('account.avatar.hint') }}</p>
          <button type="button" class="btn btn-primary wide" (click)="editorOpen.set(false)">{{ t('common.done') }}</button>
        </div>
      </div>
    }
  `,
  styleUrl: './account-card.scss',
})
export class AccountCard {
  readonly displayName = input('');
  readonly avatarUrl = input<string | null>(null);
  readonly avatarChange = output<string | null>();

  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly menuOpen = signal(false);
  readonly viewerOpen = signal(false);
  readonly editorOpen = signal(false);

  readonly email = computed(() => this.auth.user()?.email ?? '');
  readonly initials = computed(() => {
    const parts = (this.displayName() || this.email())
      .trim()
      .split(/[\s@.]+/)
      .filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '·';
  });

  openViewer(): void {
    this.menuOpen.set(false);
    this.viewerOpen.set(true);
  }

  openEditor(): void {
    this.menuOpen.set(false);
    this.editorOpen.set(true);
  }
}
