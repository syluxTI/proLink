import { DOCUMENT, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Link, Platform, PublicLink } from '../../../core/api/api.types';
import { errorMessage } from '../../../core/api/api.types';
import { BillingService } from '../../../core/api/billing.service';
import { formatBrl, type BillingOverview } from '../../../core/api/billing.types';
import { AuthService } from '../../../core/auth/auth.service';
import { platformMeta } from '../../../core/platforms/platforms';
import { MagneticDirective } from '../../../shared/motion/magnetic.directive';
import { MiniScreen } from '../../../shared/mini-screen/mini-screen';
import { PlatformIcon } from '../../../shared/platform-icon/platform-icon';

export type AdChannel = 'GOOGLE_ADS' | 'YOUTUBE' | 'INSTAGRAM' | 'FACEBOOK';

interface ChannelOption {
  key: AdChannel;
  name: string;
  hint: string;
  platform: Platform | null;
}

interface VideoOption {
  link: Link;
  tile: PublicLink;
  name: string;
  headline: string;
}

export interface CampaignConfig {
  channels: AdChannel[];
  videoLinkId: string | null;
}

const STORAGE_KEY = 'loopgate.campaign';
const FALLBACK_CREDIT_CENTS = 30000;
const CHANNEL_KEYS: AdChannel[] = ['GOOGLE_ADS', 'YOUTUBE', 'INSTAGRAM', 'FACEBOOK'];

@Component({
  selector: 'app-profile-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, MagneticDirective, MiniScreen, PlatformIcon],
  template: `
    <div class="stack">
      <section class="card identity">
        @if (avatarUrl()) {
          <img class="avatar" [src]="avatarUrl()" alt="" referrerpolicy="no-referrer" />
        } @else {
          <span class="avatar initials" aria-hidden="true">{{ initials() }}</span>
        }
        <div class="identity-text">
          <p class="eyebrow">Sua conta</p>
          <h2>{{ displayName() || 'Seu perfil' }}</h2>
          <span class="muted">{{ email() }}</span>
        </div>
      </section>

      @if (loading()) {
        <div class="loading" aria-busy="true"><span class="spinner"></span></div>
      } @else {
        @if (loadError(); as message) {
          <p class="warn-box" role="alert">{{ message }}</p>
        }

        <div class="duo">
          <section class="card plan">
            <span class="micro">{{ statusLabel() }}</span>
            <div class="plan-top">
              <p class="plan-name">{{ planName() }}</p>
              <span class="badge" [class.trial]="trialing()">{{ trialing() ? 'Teste' : statusLabel() }}</span>
            </div>
            @if (trialing()) {
              <div class="bar" aria-hidden="true"><i [style.width.%]="trialProgress()"></i></div>
              <p class="micro soft">
                {{ daysLeft() }} {{ daysLeft() === 1 ? 'dia restante' : 'dias restantes' }} · termina em {{ periodEnd() | date: 'dd/MM/yyyy' }}
              </p>
            } @else if (periodEnd(); as end) {
              <p class="micro soft">Válido até {{ end | date: 'dd/MM/yyyy' }}</p>
            }
            <a routerLink="/app/assinatura" class="btn btn-glass btn-sm">Gerenciar assinatura</a>
          </section>

          <section class="card credit">
            <span class="micro">Crédito de tráfego</span>
            <p class="credit-value">{{ creditLabel() }}</p>
            <div class="bar" aria-hidden="true"><i [style.width.%]="creditReleased() ? 100 : 0"></i></div>
            <p class="micro soft">
              @if (creditReleased()) {
                Disponível para veicular sua página.
              } @else {
                Total do plano Anual — ainda não liberado no seu plano.
              }
            </p>
            @if (!creditReleased()) {
              <a routerLink="/planos" class="btn btn-glass btn-sm">Ver plano Anual</a>
            }
          </section>
        </div>

        <section class="group">
          <div class="group-head">
            <h3>Onde veicular</h3>
            <span class="muted small">Sua URL e seu vídeo rodam nas plataformas marcadas.</span>
          </div>
          <div class="channels">
            @for (channel of channels; track channel.key) {
              <button type="button" class="channel liquid-glass" [class.on]="isChannelOn(channel.key)" [attr.aria-pressed]="isChannelOn(channel.key)" (click)="toggleChannel(channel.key)">
                <span class="mark">
                  @if (channel.platform; as platform) {
                    <app-platform-icon [platform]="platform" [size]="34" />
                  } @else {
                    <span class="gads" aria-hidden="true">
                      <svg viewBox="0 0 24 24" focusable="false">
                        <rect x="2.5" y="8.4" width="15" height="7.2" rx="3.6" transform="rotate(-60 10 12)" fill="#FBBC04" />
                        <rect x="6.5" y="8.4" width="15" height="7.2" rx="3.6" transform="rotate(60 14 12)" fill="#4285F4" />
                        <circle cx="6.1" cy="17.9" r="3.5" fill="#34A853" />
                      </svg>
                    </span>
                  }
                </span>
                <span class="opt-text">
                  <strong>{{ channel.name }}</strong>
                  <span class="micro soft">{{ channel.hint }}</span>
                </span>
                <span class="check" aria-hidden="true">
                  <svg viewBox="0 0 24 24" focusable="false"><path d="M5 13l4.5 4.5L19 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
                </span>
              </button>
            }
          </div>
          <p class="muted small">URL veiculada · <span class="url">{{ pageUrl() }}</span></p>
        </section>

        <section class="group">
          <div class="group-head">
            <h3>Vídeo do anúncio</h3>
            <span class="muted small">
              @if (videos().length > 0) {
                Montado a partir dos mini trailers das suas redes.
              } @else {
                Nenhuma das suas redes tem mini trailer pronto ainda.
              }
            </span>
          </div>
          @if (videos().length > 0) {
            <div class="videos">
              @for (video of videos(); track video.link.id) {
                <button type="button" class="video liquid-glass" [class.on]="videoLinkId() === video.link.id" [attr.aria-pressed]="videoLinkId() === video.link.id" (click)="pickVideo(video.link.id)">
                  <span class="thumb"><app-mini-screen [link]="video.tile" [playing]="videoLinkId() === video.link.id" /></span>
                  <span class="opt-text">
                    <strong>{{ video.name }}</strong>
                    <span class="micro soft">{{ video.headline }}</span>
                  </span>
                </button>
              }
            </div>
          }
          <button type="button" class="ai liquid-glass" (click)="createVideo.emit()" appMagnetic [magneticStrength]="0.14">
            <span class="ai-spark" aria-hidden="true">✦</span>
            <span class="opt-text">
              <strong>Criar vídeo com a IA LoopGate</strong>
              <span class="micro soft">A IA monta o trailer a partir do seu gosto e das suas redes.</span>
            </span>
          </button>
        </section>
      }

      <div class="foot">
        <button type="button" class="btn btn-secondary" (click)="back.emit()">Voltar ao painel</button>
        <button type="button" class="btn btn-danger" (click)="auth.logout()">Sair da conta</button>
      </div>
    </div>
  `,
  styleUrl: './profile-section.scss',
})
export class ProfileSection {
  readonly links = input.required<Link[]>();
  readonly pageUrl = input.required<string>();
  readonly displayName = input('');
  readonly avatarUrl = input<string | null>(null);
  readonly back = output<void>();
  readonly createVideo = output<void>();

  readonly auth = inject(AuthService);
  private readonly billing = inject(BillingService);
  private readonly document = inject(DOCUMENT);

  readonly channels: ChannelOption[] = [
    { key: 'GOOGLE_ADS', name: 'Google Ads', hint: 'Busca e Display', platform: null },
    { key: 'YOUTUBE', name: 'YouTube', hint: 'In-stream e Shorts', platform: 'YOUTUBE' },
    { key: 'INSTAGRAM', name: 'Instagram', hint: 'Reels e Stories', platform: 'INSTAGRAM' },
    { key: 'FACEBOOK', name: 'Facebook', hint: 'Feed e Reels', platform: 'FACEBOOK' },
  ];

  readonly overview = signal<BillingOverview | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);

  private readonly stored = this.restore();
  readonly selectedChannels = signal<AdChannel[]>(this.stored.channels);
  readonly videoLinkId = signal<string | null>(this.stored.videoLinkId);

  readonly email = computed(() => this.auth.user()?.email ?? '');
  readonly initials = computed(() => {
    const parts = (this.displayName() || this.email())
      .trim()
      .split(/[\s@.]+/)
      .filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '·';
  });

  private readonly subscription = computed(() => this.overview()?.subscription ?? null);
  readonly planName = computed(() => this.subscription()?.planName ?? '—');
  readonly trialing = computed(() => this.subscription()?.status === 'TRIALING');
  readonly daysLeft = computed(() => Math.max(0, this.subscription()?.daysLeft ?? 0));
  readonly periodEnd = computed(() => this.subscription()?.currentPeriodEnd ?? null);

  readonly statusLabel = computed(() => {
    switch (this.subscription()?.status) {
      case 'TRIALING':
        return 'Em teste';
      case 'ACTIVE':
        return 'Ativo';
      case 'EXPIRED':
        return 'Expirado';
      case 'CANCELED':
        return 'Cancelado';
      default:
        return 'Assinatura';
    }
  });

  readonly trialProgress = computed(() => {
    const total = this.overview()?.plans.find((plan) => plan.code === 'FREE_TRIAL')?.durationDays ?? 30;
    return Math.min(100, Math.max(0, (this.daysLeft() / total) * 100));
  });

  readonly creditReleased = computed(() => (this.subscription()?.entitlements.paidTrafficBudgetCents ?? 0) > 0);
  readonly creditCents = computed(() => {
    const own = this.subscription()?.entitlements.paidTrafficBudgetCents ?? 0;
    if (own > 0) return own;
    const annual = this.overview()?.plans.find((plan) => plan.code === 'ANNUAL')?.entitlements.paidTrafficBudgetCents ?? 0;
    return annual > 0 ? annual : FALLBACK_CREDIT_CENTS;
  });
  readonly creditLabel = computed(() => formatBrl(this.creditCents()));

  readonly videos = computed<VideoOption[]>(() =>
    this.links()
      .filter((link) => link.trailer?.status === 'READY' && link.trailer.script)
      .map((link) => ({
        link,
        name: link.label?.trim() || platformMeta(link.platform).name,
        headline: link.trailer!.script!.headline,
        tile: {
          id: link.id,
          platform: link.platform,
          label: link.label,
          handle: link.handle,
          url: link.url,
          tileSize: 'W' as const,
          preview: link.preview,
          trailer: link.trailer!.script,
        },
      })),
  );

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.overview.set(await this.billing.overview());
    } catch (error) {
      this.loadError.set(errorMessage(error, 'Não foi possível carregar sua assinatura.'));
    } finally {
      this.loading.set(false);
    }
  }

  isChannelOn(key: AdChannel): boolean {
    return this.selectedChannels().includes(key);
  }

  toggleChannel(key: AdChannel): void {
    this.selectedChannels.update((list) => (list.includes(key) ? list.filter((item) => item !== key) : [...list, key]));
    this.persist();
  }

  pickVideo(id: string): void {
    this.videoLinkId.update((current) => (current === id ? null : id));
    this.persist();
  }

  private persist(): void {
    const config: CampaignConfig = { channels: this.selectedChannels(), videoLinkId: this.videoLinkId() };
    try {
      this.document.defaultView?.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      return;
    }
  }

  private restore(): CampaignConfig {
    const empty: CampaignConfig = { channels: [], videoLinkId: null };
    try {
      const raw = this.document.defaultView?.localStorage.getItem(STORAGE_KEY);
      if (!raw) return empty;
      const parsed = JSON.parse(raw) as Partial<CampaignConfig>;
      return {
        channels: Array.isArray(parsed.channels) ? parsed.channels.filter((key): key is AdChannel => CHANNEL_KEYS.includes(key as AdChannel)) : [],
        videoLinkId: typeof parsed.videoLinkId === 'string' ? parsed.videoLinkId : null,
      };
    } catch {
      return empty;
    }
  }
}
