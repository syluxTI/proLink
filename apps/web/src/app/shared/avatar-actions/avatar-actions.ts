import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, model, output } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { ScrollLockService } from '../../core/motion/scroll-lock';
import { ImagePicker } from '../image-picker/image-picker';

export type AvatarAction = 'view' | 'edit';

export function avatarInitials(displayName: string, email: string): string {
  const parts = (displayName || email)
    .trim()
    .split(/[\s@.]+/)
    .filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '·';
}

@Component({
  selector: 'app-avatar-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'dismiss.emit()',
  },
  template: `
    <button type="button" class="menu-scrim" tabindex="-1" [attr.aria-label]="t('common.close')" (click)="dismiss.emit()"></button>
    <div class="avatar-menu" role="menu">
      <button type="button" role="menuitem" (click)="view.emit()">{{ t('account.avatar.view') }}</button>
      <span class="sep" aria-hidden="true"></span>
      <button type="button" role="menuitem" (click)="edit.emit()">{{ t('account.avatar.edit') }}</button>
    </div>
  `,
  styleUrl: './avatar-menu.scss',
})
export class AvatarMenu {
  readonly view = output<void>();
  readonly edit = output<void>();
  readonly dismiss = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly t = inject(I18nService).t;

  onDocumentClick(event: Event): void {
    const anchor = this.host.nativeElement.parentElement;
    const target = event.target;
    if (anchor && target instanceof Node && anchor.contains(target)) return;
    this.dismiss.emit();
  }
}

@Component({
  selector: 'app-avatar-overlays',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ImagePicker],
  template: `
    @if (mode() === 'view') {
      <div class="avatar-modal viewer" role="dialog" aria-modal="true" [attr.aria-label]="t('account.avatar.view')">
        <button type="button" class="modal-scrim" [attr.aria-label]="t('common.close')" (click)="mode.set(null)"></button>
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

    @if (mode() === 'edit') {
      <div class="avatar-modal" role="dialog" aria-modal="true" [attr.aria-label]="t('account.avatar.edit')">
        <button type="button" class="modal-scrim" [attr.aria-label]="t('common.close')" (click)="mode.set(null)"></button>
        <div class="sheet card">
          <header class="sheet-head">
            <h3>{{ t('account.avatar.title') }}</h3>
            <button type="button" class="close" [attr.aria-label]="t('common.close')" (click)="mode.set(null)">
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
          <p class="micro avatar-hint">{{ t('account.avatar.hint') }}</p>
          <button type="button" class="btn btn-primary wide" (click)="mode.set(null)">{{ t('common.done') }}</button>
        </div>
      </div>
    }
  `,
  styleUrl: './avatar-overlays.scss',
})
export class AvatarOverlays {
  readonly mode = model<AvatarAction | null>(null);
  readonly displayName = input('');
  readonly avatarUrl = input<string | null>(null);
  readonly avatarChange = output<string | null>();

  private readonly auth = inject(AuthService);
  private readonly scrollLock = inject(ScrollLockService);
  readonly t = inject(I18nService).t;

  readonly initials = computed(() => avatarInitials(this.displayName(), this.auth.user()?.email ?? ''));

  private overlayLocked = false;

  constructor() {
    effect(() => {
      const open = this.mode() !== null;
      if (open === this.overlayLocked) return;
      this.overlayLocked = open;
      if (open) this.scrollLock.lock();
      else this.scrollLock.unlock();
    });
    inject(DestroyRef).onDestroy(() => {
      if (!this.overlayLocked) return;
      this.overlayLocked = false;
      this.scrollLock.unlock();
    });
  }
}
