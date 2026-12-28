import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { AvatarMenu, AvatarOverlays, avatarInitials, type AvatarAction } from '../../../shared/avatar-actions/avatar-actions';

@Component({
  selector: 'app-account-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AvatarMenu, AvatarOverlays],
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
          <app-avatar-menu (view)="openViewer()" (edit)="openEditor()" (dismiss)="menuOpen.set(false)" />
        }
      </div>

      <div class="identity-text">
        <p class="eyebrow">{{ t('account.eyebrow') }}</p>
        @if (editingName()) {
          <input
            #nameInput
            class="name-input"
            type="text"
            maxlength="60"
            autocomplete="name"
            [value]="displayName()"
            [attr.aria-label]="t('dashboard.profile.name')"
            (input)="nameChange.emit($any($event.target).value)"
            (keydown.enter)="stopEditName()"
            (blur)="stopEditName()"
          />
        } @else {
          <button type="button" class="name-btn" (click)="startEditName()" [attr.aria-label]="t('account.editName')">
            <h2>{{ displayName() || t('account.fallbackName') }}</h2>
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M4 20h4l10.5-10.5a2.1 2.1 0 00-3-3L5 17v3z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
            </svg>
          </button>
        }
        <span class="muted">{{ email() }}</span>
      </div>
    </section>

    <app-avatar-overlays [(mode)]="overlay" [displayName]="displayName()" [avatarUrl]="avatarUrl()" (avatarChange)="avatarChange.emit($event)" />
  `,
  styleUrl: './account-card.scss',
})
export class AccountCard {
  readonly displayName = input('');
  readonly avatarUrl = input<string | null>(null);
  readonly avatarChange = output<string | null>();
  readonly nameChange = output<string>();

  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);
  readonly t = this.i18n.t;

  readonly menuOpen = signal(false);
  readonly editingName = signal(false);
  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');
  private readonly injector = inject(Injector);
  readonly overlay = signal<AvatarAction | null>(null);

  readonly email = computed(() => this.auth.user()?.email ?? '');
  readonly initials = computed(() => avatarInitials(this.displayName(), this.email()));

  startEditName(): void {
    this.editingName.set(true);
    afterNextRender(() => this.nameInput()?.nativeElement.focus(), { injector: this.injector });
  }

  stopEditName(): void {
    this.editingName.set(false);
  }

  openViewer(): void {
    this.menuOpen.set(false);
    this.overlay.set('view');
  }

  openEditor(): void {
    this.menuOpen.set(false);
    this.overlay.set('edit');
  }
}
