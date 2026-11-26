import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <main class="page">
      <p class="eyebrow">404</p>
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
      min-height: 100dvh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      gap: 12px;
      padding: 24px;
    }
    h1 {
      font-size: clamp(30px, 5vw, 48px);
    }
    .row {
      display: flex;
      gap: 10px;
      margin-top: 16px;
    }
  `,
})
export class NotFound {}
