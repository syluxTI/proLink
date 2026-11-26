import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith } from 'rxjs';
import { NavigationEnd } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-top-nav',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <header class="nav">
      <div class="container inner">
        <a routerLink="/" class="brand" aria-label="Lync, página inicial">
          <img src="lync.png" alt="Lync" class="wordmark" width="84" height="26" />
        </a>
        <nav class="actions">
          <ng-content />
          @if (auth.isAuthenticated()) {
            @if (!onDashboard()) {
              <a routerLink="/app" class="btn btn-primary btn-sm">Meu painel</a>
            }
            <button type="button" class="btn btn-ghost btn-sm" (click)="auth.logout()">Sair</button>
          } @else {
            <a routerLink="/entrar" class="btn btn-primary btn-sm">Entrar</a>
          }
        </nav>
      </div>
    </header>
  `,
  styles: `
    .nav {
      position: sticky;
      top: 0;
      z-index: 50;
      background: var(--glass);
      backdrop-filter: saturate(180%) blur(20px);
      -webkit-backdrop-filter: saturate(180%) blur(20px);
      border-bottom: 1px solid var(--border);
    }
    .inner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      height: 56px;
    }
    .brand {
      display: inline-flex;
      align-items: center;
    }
    .wordmark {
      height: 26px;
      width: auto;
      display: block;
    }
    .actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    @media (max-width: 600px) {
      .inner {
        height: 52px;
      }
      .wordmark {
        height: 22px;
      }
      .actions {
        gap: 6px;
      }
      .actions .btn {
        height: 36px;
        padding-inline: 12px;
        font-size: 13px;
      }
    }
  `,
})
export class TopNav {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );
  readonly onDashboard = computed(() => this.url().startsWith('/app'));
}
