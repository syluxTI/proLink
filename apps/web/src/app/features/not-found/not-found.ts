import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Texture } from '../../shared/texture/texture';

@Component({
  selector: 'app-not-found',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Texture],
  template: `
    <main class="page">
      <app-texture />
      <p class="eyebrow">Fora da malha · 404</p>
      <h1>Essa página não existe.</h1>
      <p class="muted">O endereço pode estar errado ou a página ainda não foi criada.</p>
      <div class="row">
        <a routerLink="/" class="btn btn-secondary">Início</a>
        <a routerLink="/entrar" class="btn btn-primary">Criar essa página</a>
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
export class NotFound {}
