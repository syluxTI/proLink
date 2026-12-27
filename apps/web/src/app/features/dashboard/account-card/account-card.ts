import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { I18nService } from '../../../core/i18n/i18n.service';
import { ScrollLockService } from '../../../core/motion/scroll-lock';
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
          <p class="micro avatar-hint">{{ t('account.avatar.hint') }}</p>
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
  readonly nameChange = output<string>();

  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);
  private readonly scrollLock = inject(ScrollLockService);
  readonly t = this.i18n.t;

  readonly menuOpen = signal(false);
  readonly editingName = signal(false);
  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');
  private readonly injector = inject(Injector);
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

  private overlayLocked = false;

  constructor() {
    effect(() => {
      const open = this.viewerOpen() || this.editorOpen();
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

  startEditName(): void {
    this.editingName.set(true);
    afterNextRender(() => this.nameInput()?.nativeElement.focus(), { injector: this.injector });
  }

  stopEditName(): void {
    this.editingName.set(false);
  }

  openViewer(): void {
    this.menuOpen.set(false);
    this.viewerOpen.set(true);
  }

  openEditor(): void {
    this.menuOpen.set(false);
    this.editorOpen.set(true);
  }
}
