import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, effect, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NotificationsService } from '../../core/api/notifications.service';
import { ReferralsService } from '../../core/api/referrals.service';
import type { ReferralGuest, ReferralOverview } from '../../core/api/referrals.types';
import { AuthService } from '../../core/auth/auth.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { LocalizedRoutes } from '../../core/i18n/localized-routes';
import { ToastService } from '../toast/toast';

const RING_MS = 1600;

@Component({
  selector: 'app-notification-bell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  host: {
    '(document:keydown.escape)': 'close()',
    '(document:pointerdown)': 'onOutside($event)',
    '(window:resize)': 'reposition()',
  },
  template: `
    <div class="wrap" [class.open]="open()">
      <button
        type="button"
        class="bell"
        [class.ringing]="ringing()"
        [class.has-unread]="unread() > 0"
        [attr.aria-expanded]="open()"
        [attr.aria-label]="unread() > 0 ? t('notifications.ariaUnread', { count: unread() }) : t('notifications.aria')"
        (click)="toggle()"
      >
        <span class="glyph" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <path class="dome" d="M18 15.2V10.4a6 6 0 1 0-12 0v4.8l-1.5 2.3h15z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" />
            <path class="clapper" d="M9.8 20.2a2.4 2.4 0 0 0 4.4 0" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
          </svg>
        </span>
        @if (unread() > 0) {
          <span class="badge" aria-hidden="true">{{ unread() > 9 ? '9+' : unread() }}</span>
        }
      </button>

      @if (open()) {
        <section #panel class="panel liquid-glass rich" popover="manual" role="dialog" [attr.aria-label]="t('notifications.title')">
          <header class="panel-head">
            <div>
              <p class="eyebrow">{{ t('notifications.title') }}</p>
              <p class="credit">{{ creditLabel() }}</p>
              <p class="note soft">{{ t('notifications.creditCaption') }}</p>
            </div>
            <button type="button" class="dismiss" [attr.aria-label]="t('common.close')" (click)="close()">
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
            </button>
          </header>

          @if (loading()) {
            <div class="loading" [attr.aria-busy]="true"><span class="spinner"></span></div>
          } @else {
            @if (waiting().length > 0) {
              <div class="heat">
                <span class="pulse" aria-hidden="true"></span>
                <p>{{ t('notifications.waitingHeadline', { count: waiting().length, amount: pendingLabel() }) }}</p>
              </div>
              <ul class="guests">
                @for (guest of waiting(); track guest.id) {
                  <li class="guest">
                    <span class="face">
                      @if (guest.avatarUrl) {
                        <img [src]="guest.avatarUrl" alt="" referrerpolicy="no-referrer" />
                      } @else {
                        <span class="initials">{{ guest.initials }}</span>
                      }
                      <span class="dot" aria-hidden="true"></span>
                    </span>
                    <span class="guest-text">
                      <span class="guest-top">
                        <strong>{{ guest.name || t('notifications.someone') }}</strong>
                        <span class="locked">
                          <span class="amount">{{ amount(guest.rewardCents) }}</span>
                          <span class="note soft">{{ t('notifications.locked') }}</span>
                        </span>
                      </span>
                      <span class="note soft">{{ t('notifications.joinedWhen', { when: when(guest.joinedAt) }) }}</span>
                      <span class="note warn">{{ t('notifications.notSubscribed', { price: targetLabel() }) }}</span>
                    </span>
                    <button type="button" class="press" [disabled]="busyId() === guest.id || !guest.canNudge" (click)="press(guest)">
                      {{ guest.canNudge ? t('notifications.press') : t('notifications.pressed') }}
                    </button>
                  </li>
                }
              </ul>
            } @else {
              <div class="empty">
                <p class="empty-title">{{ t('notifications.empty.title') }}</p>
                <p class="note soft">{{ t('notifications.empty.text', { amount: rewardLabel(), price: targetLabel() }) }}</p>
              </div>
            }

            @if (earned().length > 0) {
              <ul class="earned">
                @for (guest of earned(); track guest.id) {
                  <li>
                    <span class="tick" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none"><path d="M5 13l4.5 4.5L19 7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
                    </span>
                    <span class="note">{{ t('notifications.earned', { name: guest.name || t('notifications.someone'), amount: amount(guest.rewardCents) }) }}</span>
                  </li>
                }
              </ul>
            }

            @if (news().length > 0) {
              <p class="eyebrow">{{ t('notifications.updates') }}</p>
              <ul class="news">
                @for (item of news(); track item.id) {
                  <li>
                    <strong>{{ t(item.titleKey) }}</strong>
                    <span class="note soft">{{ t(item.bodyKey, item.params) }}</span>
                    <span class="note soft">{{ when(item.createdAt) }}</span>
                  </li>
                }
              </ul>
            }

            <footer class="panel-foot">
              <button type="button" class="btn btn-glass btn-sm" (click)="copyLink()">{{ copied() ? t('common.copied') : t('notifications.copyLink') }}</button>
              <a [routerLink]="urls.dashboard()" class="btn btn-ghost btn-sm" (click)="close()">{{ t('notifications.openPanel') }}</a>
            </footer>
          }
        </section>
      }
    </div>
  `,
  styles: `
    :host {
      display: inline-flex;
    }
    .wrap {
      position: relative;
      display: inline-flex;
    }
    .bell {
      position: relative;
      width: 42px;
      height: 42px;
      display: grid;
      place-items: center;
      border-radius: 999px;
      box-shadow: var(--edge-soft), inset 0 1px 0 var(--film-edge), 0 7px 18px rgba(var(--shadow-rgb), var(--shadow-a-05, 0.5));
      color: var(--text);
      background: rgba(var(--bg-rgb), 0.5);
      backdrop-filter: blur(26px) saturate(180%);
      -webkit-backdrop-filter: blur(26px) saturate(180%);
      
      cursor: pointer;
      transition:
        transform 0.5s var(--ease),
        opacity 0.35s var(--ease),
        border-color 0.4s var(--ease);
    }
    @media (min-width: 901px) {
      .bell {
        color: var(--brand);
      }
    }
    .bell:hover {
      transform: translateY(-1px);
      box-shadow: 0 0 0 1px rgba(var(--fg-rgb), 0.28), var(--edge-soft);
    }
    .wrap.open .bell {
      opacity: 0;
      transform: scale(0.6);
      pointer-events: none;
    }
    .glyph {
      display: block;
      width: 21px;
      height: 21px;
      transform-origin: 50% 14%;
    }
    .glyph svg {
      display: block;
      width: 100%;
      height: 100%;
    }
    .bell.ringing .glyph {
      animation: bell-swing 1.55s cubic-bezier(0.36, 0.07, 0.19, 0.97);
    }
    .bell.ringing .clapper {
      animation: clapper-swing 1.55s cubic-bezier(0.36, 0.07, 0.19, 0.97) 0.07s;
      transform-origin: 50% 20%;
    }
    .badge {
      position: absolute;
      right: -1px;
      bottom: -1px;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      display: grid;
      place-items: center;
      border-radius: 999px;
      background: #ff3b30;
      color: #fff;
      font-family: var(--font-mark);
      font-size: 10px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      line-height: 1;
      box-shadow: var(--edge-soft), 0 4px 14px rgba(255, 59, 48, 0.5);
      
    }
    .bell.has-unread .badge {
      animation: badge-pop 0.5s cubic-bezier(0.2, 1.4, 0.3, 1);
    }

    .panel {
      position: fixed;
      inset: auto;
      top: var(--panel-top, calc(17px + var(--safe-top, 0px)));
      inset-inline-end: var(--panel-end, clamp(14px, 2.4vw, 26px));
      z-index: 2147483100;
      width: min(92vw, 372px);
      height: auto;
      max-height: min(82svh, 620px);
      margin: 0;
      border: 0;
      color: var(--text);
      overflow-y: auto;
      overscroll-behavior: contain;
      display: flex;
      flex-direction: column;
      gap: 13px;
      padding: 17px 17px 15px;
      border-radius: 26px;
      transform-origin: top right;
      animation: panel-grow 0.56s cubic-bezier(0.16, 0.84, 0.24, 1) both;
      --lg-blur: 30px;
    }
    .panel:popover-open {
      display: flex;
    }
    .panel::backdrop {
      background: transparent;
    }
    :host-context(.rtl) .panel {
      transform-origin: top left;
    }
    .panel-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
    }
    .eyebrow {
      font-family: var(--font-mark);
      font-size: 9px;
      font-weight: 500;
      color: var(--text-3);
      text-transform: uppercase;
      letter-spacing: 0.24em;
      margin-bottom: 5px;
    }
    .credit {
      font-size: 30px;
      font-weight: 200;
      letter-spacing: -0.045em;
      line-height: 1;
      font-variant-numeric: tabular-nums;
    }
    .note {
      font-family: var(--font-body);
      font-size: 11.5px;
      font-weight: 400;
      text-transform: none;
      letter-spacing: 0;
      line-height: 1.45;
      color: var(--text-2);
    }
    .soft {
      color: var(--text-3);
    }
    .warn {
      color: #ff9f0a;
    }
    .dismiss {
      width: 28px;
      height: 28px;
      display: grid;
      place-items: center;
      border-radius: 999px;
      box-shadow: var(--edge-soft);
      background: transparent;
      color: var(--text-3);
      cursor: pointer;
      transition: color 0.3s var(--ease);
    }
    .dismiss:hover {
      color: var(--text);
    }
    .dismiss svg {
      width: 14px;
      height: 14px;
    }

    .heat p {
      margin: 0;
    }
    .heat {
      display: flex;
      align-items: center;
      gap: 9px;
      padding: 9px 12px;
      border-radius: 16px;
      box-shadow: var(--edge-soft);
      background: linear-gradient(120deg, rgba(255, 159, 10, 0.17), rgba(255, 59, 48, 0.12));
      font-size: 12px;
      line-height: 1.4;
    }
    .pulse {
      flex: none;
      width: 8px;
      height: 8px;
      border-radius: 999px;
      background: #ff9f0a;
      box-shadow: 0 0 0 0 rgba(255, 159, 10, 0.6);
      animation: pulse-ring 1.9s ease-out infinite;
    }

    .guests,
    .earned {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 9px;
    }
    .news {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 9px;
    }
    .news li {
      display: flex;
      flex-direction: column;
      gap: 3px;
      padding: 11px;
      border-radius: 14px;
      background: rgba(var(--fg-rgb), 0.05);
      box-shadow: var(--edge-soft);
    }
    .news strong {
      font-size: 13px;
      font-weight: 500;
      letter-spacing: -0.01em;
    }
    .guest {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      grid-template-areas: 'face text' 'press press';
      align-items: start;
      gap: 9px 10px;
      padding: 11px;
      border-radius: 18px;
      box-shadow: var(--edge-soft);
      background: rgba(var(--fg-rgb), 0.05);
    }
    .face {
      grid-area: face;
      position: relative;
      width: 36px;
      height: 36px;
    }
    .face img,
    .initials {
      width: 36px;
      height: 36px;
      border-radius: 999px;
      object-fit: cover;
      display: grid;
      place-items: center;
      background: rgba(var(--fg-rgb), 0.12);
      font-family: var(--font-mark);
      font-size: 13px;
      letter-spacing: 0.02em;
    }
    .face .dot {
      position: absolute;
      right: -1px;
      bottom: -1px;
      width: 11px;
      height: 11px;
      border-radius: 999px;
      background: #ff9f0a;
      border: 2px solid rgba(var(--bg-rgb), 0.92);
    }
    .guest-text {
      grid-area: text;
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .guest-top {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
    }
    .guest-top strong {
      font-size: 14px;
      font-weight: 500;
      letter-spacing: -0.015em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .locked {
      flex: none;
      display: flex;
      align-items: baseline;
      gap: 4px;
    }
    .amount {
      font-size: 14px;
      font-weight: 500;
      letter-spacing: -0.03em;
      font-variant-numeric: tabular-nums;
      color: #ff9f0a;
    }
    .press {
      grid-area: press;
      height: 33px;
      border-radius: 999px;
      border: none;
      cursor: pointer;
      font-family: var(--font-mark);
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.02em;
      color: #1a1205;
      background: linear-gradient(120deg, #ffd60a, #ff9f0a);
      box-shadow: 0 10px 26px rgba(255, 159, 10, 0.32);
      transition:
        transform 0.35s var(--ease),
        box-shadow 0.35s var(--ease),
        opacity 0.3s var(--ease);
    }
    .press:hover:not(:disabled) {
      transform: translateY(-1px);
      box-shadow: 0 14px 32px rgba(255, 159, 10, 0.44);
    }
    .press:disabled {
      cursor: default;
      opacity: 0.45;
      box-shadow: none;
    }

    .earned li {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--text-2);
    }
    .tick {
      flex: none;
      width: 18px;
      height: 18px;
      display: grid;
      place-items: center;
      border-radius: 999px;
      background: rgba(52, 199, 89, 0.18);
      color: #34c759;
    }
    .tick svg {
      width: 11px;
      height: 11px;
    }

    .empty {
      display: flex;
      flex-direction: column;
      gap: 5px;
      padding: 13px;
      border-radius: 18px;
      box-shadow: var(--edge-soft);
    }
    .empty-title {
      font-size: 14px;
      font-weight: 400;
      letter-spacing: -0.02em;
    }

    .panel-foot {
      display: flex;
      gap: 7px;
    }
    .panel-foot .btn {
      flex: 1;
    }
    .loading {
      display: grid;
      place-items: center;
      min-height: 96px;
    }

    @keyframes bell-swing {
      0% {
        transform: rotate(0deg);
      }
      8% {
        transform: rotate(17deg);
      }
      22% {
        transform: rotate(-13.5deg);
      }
      36% {
        transform: rotate(9deg);
      }
      50% {
        transform: rotate(-5.8deg);
      }
      64% {
        transform: rotate(3.4deg);
      }
      78% {
        transform: rotate(-1.8deg);
      }
      90% {
        transform: rotate(0.7deg);
      }
      100% {
        transform: rotate(0deg);
      }
    }
    @keyframes clapper-swing {
      0% {
        transform: translateX(0);
      }
      10% {
        transform: translateX(2.2px);
      }
      26% {
        transform: translateX(-1.8px);
      }
      44% {
        transform: translateX(1.2px);
      }
      62% {
        transform: translateX(-0.7px);
      }
      80% {
        transform: translateX(0.3px);
      }
      100% {
        transform: translateX(0);
      }
    }
    @keyframes badge-pop {
      0% {
        transform: scale(0.3);
        opacity: 0;
      }
      60% {
        transform: scale(1.18);
        opacity: 1;
      }
      100% {
        transform: scale(1);
      }
    }
    @keyframes pulse-ring {
      0% {
        box-shadow: 0 0 0 0 rgba(255, 159, 10, 0.55);
      }
      70% {
        box-shadow: 0 0 0 9px rgba(255, 159, 10, 0);
      }
      100% {
        box-shadow: 0 0 0 0 rgba(255, 159, 10, 0);
      }
    }
    @keyframes panel-grow {
      0% {
        opacity: 0;
        border-radius: 999px;
        transform: scale(0.14) translate(10px, -10px);
      }
      55% {
        opacity: 1;
      }
      100% {
        opacity: 1;
        border-radius: 26px;
        transform: scale(1) translate(0, 0);
      }
    }

    @media (max-width: 560px) {
      .panel {
        top: 62px;
        inset-inline: 12px;
        width: auto;
        max-height: calc(100svh - 86px);
        transform-origin: top right;
      }
      :host-context(.rtl) .panel {
        transform-origin: top left;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .bell.ringing .glyph,
      .bell.ringing .clapper,
      .bell.has-unread .badge,
      .pulse {
        animation: none;
      }
      .panel {
        animation: panel-fade 0.2s ease both;
      }
    }
    @keyframes panel-fade {
      from {
        opacity: 0;
      }
      to {
        opacity: 1;
      }
    }
  `,
})
export class NotificationBell {
  private readonly notifications = inject(NotificationsService);
  private readonly referrals = inject(ReferralsService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly document = inject(DOCUMENT);
  readonly i18n = inject(I18nService);
  readonly urls = inject(LocalizedRoutes);
  readonly t = this.i18n.t;

  readonly open = signal(false);
  private readonly panelRef = viewChild<ElementRef<HTMLElement>>('panel');
  readonly ringing = signal(false);
  readonly loading = signal(false);
  readonly copied = signal(false);
  readonly busyId = signal<string | null>(null);
  private readonly data = signal<ReferralOverview | null>(null);
  private ringTimer: ReturnType<typeof setTimeout> | null = null;

  readonly unread = this.notifications.unread;

  readonly news = computed(() => this.notifications.items().filter((item) => !item.type.startsWith('REFERRAL_')));
  readonly waiting = computed<ReferralGuest[]>(() => this.data()?.guests.filter((guest) => guest.status === 'JOINED') ?? []);
  readonly earned = computed<ReferralGuest[]>(() => this.data()?.guests.filter((guest) => guest.status === 'CONVERTED') ?? []);
  readonly creditLabel = computed(() => this.i18n.formatCurrency(this.data()?.creditCents ?? 0));
  readonly pendingLabel = computed(() => this.i18n.formatCurrency(this.data()?.pendingCents ?? 0));
  readonly rewardLabel = computed(() => this.i18n.formatCurrency(this.data()?.rewardCents ?? 2000));
  readonly targetLabel = computed(() => this.i18n.formatCurrency(this.data()?.targetPriceCents ?? 2700));
  readonly inviteUrl = computed(() => {
    const code = this.data()?.code;
    return code ? this.urls.absolute('invite', code) : '';
  });

  constructor() {
    effect(() => {
      this.notifications.arrival();
      if (this.notifications.unread() > 0) this.ring();
    });
    effect(() => {
      if (!this.auth.isAuthenticated()) this.open.set(false);
    });
    afterRenderEffect(() => {
      const panel = this.panelRef()?.nativeElement as (HTMLElement & { showPopover?: () => void }) | undefined;
      if (!panel) return;
      try {
        if (!panel.matches(':popover-open')) panel.showPopover?.();
      } catch {
        return;
      }
    });
  }

  toggle(): void {
    if (this.open()) {
      this.close();
      return;
    }
    this.reposition();
    this.open.set(true);
    this.copied.set(false);
    void this.load();
    void this.notifications.markAllRead();
  }

  close(): void {
    this.open.set(false);
  }

  reposition(): void {
    const view = this.document.defaultView;
    const bell = this.host.nativeElement.querySelector('.bell') as HTMLElement | null;
    if (!view || !bell) return;
    const rect = bell.getBoundingClientRect();
    const rtl = view.getComputedStyle(this.host.nativeElement).direction === 'rtl';
    const end = rtl ? rect.left : view.innerWidth - rect.right;
    const style = this.host.nativeElement.style;
    style.setProperty('--panel-top', `${Math.round(rect.top)}px`);
    style.setProperty('--panel-end', `${Math.round(end)}px`);
  }

  onOutside(event: Event): void {
    if (!this.open()) return;
    const target = event.target as Node | null;
    if (target && !this.host.nativeElement.contains(target)) this.close();
  }

  amount(cents: number): string {
    return this.i18n.formatCurrency(cents);
  }

  when(value: string | null): string {
    return value ? this.i18n.formatRelativeTime(value) : '';
  }

  async press(guest: ReferralGuest): Promise<void> {
    if (!guest.canNudge || this.busyId()) return;
    this.busyId.set(guest.id);
    try {
      const result = await this.referrals.nudge(guest.id);
      this.data.update((current) =>
        current ? { ...current, guests: current.guests.map((item) => (item.id === guest.id ? result.guest : item)) } : current,
      );
      await this.copy(this.t('notifications.nudgeText', { price: this.targetLabel(), url: this.inviteUrl() }));
      this.toast.success(this.t('notifications.pressDone', { name: guest.name ?? this.t('notifications.someone') }));
    } catch {
      this.toast.error(this.t('notifications.pressError'));
    } finally {
      this.busyId.set(null);
    }
  }

  async copyLink(): Promise<void> {
    const url = this.inviteUrl();
    if (!url) return;
    const done = await this.copy(this.t('account.referral.shareText', { url }));
    if (!done) {
      this.toast.error(this.t('dashboard.toast.copyError'));
      return;
    }
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 2200);
  }

  private async load(): Promise<void> {
    this.loading.set(this.data() === null);
    try {
      this.data.set(await this.referrals.overview());
    } catch {
      return;
    } finally {
      this.loading.set(false);
    }
  }

  private async copy(text: string): Promise<boolean> {
    try {
      await this.document.defaultView?.navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  private ring(): void {
    if (this.ringTimer) clearTimeout(this.ringTimer);
    this.ringing.set(true);
    this.ringTimer = setTimeout(() => this.ringing.set(false), RING_MS);
  }
}
