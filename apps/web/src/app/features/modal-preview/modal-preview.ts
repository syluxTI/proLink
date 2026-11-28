import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { LinkEditor } from '../dashboard/link-editor/link-editor';
import { TrailerSheet } from '../dashboard/trailer-sheet/trailer-sheet';
import type { Link } from '../../core/api/api.types';

const SAMPLE: Link = {
  id: 'preview-1',
  platform: 'INSTAGRAM',
  label: 'Instagram',
  handle: 'marina.arq',
  url: 'https://instagram.com/marina.arq',
  position: 0,
  tileSize: 'W',
  coverUrl: null,
  coverType: 'IMAGE',
  coverMuted: true,
  preview: null,
  trailer: null,
  isActive: true,
  clicks: 128,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

@Component({
  selector: 'app-modal-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LinkEditor, TrailerSheet],
  template: `
    <main class="container page">
      <h1>Prévia dos modais</h1>
      <div class="row">
        <button type="button" class="btn btn-primary" (click)="which.set('editor')">Editor de rede</button>
        <button type="button" class="btn btn-secondary" (click)="which.set('trailer')">Trailer</button>
        <button type="button" class="btn btn-ghost" (click)="which.set(null)">Fechar</button>
      </div>
    </main>
    @if (which() === 'editor') {
      <app-link-editor [link]="sample" [error]="'Informe um endereço válido para continuar.'" (cancel)="which.set(null)" />
    }
    @if (which() === 'trailer') {
      <app-trailer-sheet [link]="sample" [claude]="true" (cancel)="which.set(null)" />
    }
  `,
  styles: `
    .page {
      padding-top: 120px;
      display: flex;
      flex-direction: column;
      gap: 24px;
    }
    .row {
      display: flex;
      gap: 10px;
    }
  `,
})
export class ModalPreview {
  readonly which = signal<'editor' | 'trailer' | null>('editor');
  readonly sample = SAMPLE;
}
