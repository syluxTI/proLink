import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { animate, spring } from 'animejs';
import type { Link } from '../../../core/api/api.types';
import { MotionService } from '../../../core/motion/motion';
import { platformMeta } from '../../../core/platforms/platforms';
import { MiniScreen } from '../../../shared/mini-screen/mini-screen';
import { PlatformIcon } from '../../../shared/platform-icon/platform-icon';

@Component({
  selector: 'app-trailer-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, MiniScreen, PlatformIcon],
  host: {
    '(keydown.escape)': 'cancel.emit()',
  },
  template: `
    <div class="scrim" (click)="cancel.emit()"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Mini trailer">
      <span class="grabber" aria-hidden="true"></span>
      <div class="head">
        <app-platform-icon [platform]="link().platform" [size]="44" />
        <div>
          <h2>Mini trailer · {{ meta().name }}</h2>
          <p class="muted small">
            @if (claude()) {
              O Claude analisa o que você contar e escreve um trailer curto, no seu estilo, que roda em loop na tela.
            } @else {
              Geramos um trailer padrão a partir do que você contar. Configure ANTHROPIC_API_KEY no servidor para usar o Claude.
            }
          </p>
        </div>
      </div>

      <div class="stage">
        <div class="preview" [class.wide]="true">
          <app-mini-screen [link]="previewLink()" [playing]="true" />
        </div>
      </div>

      <div class="field">
        <label>Ritmo</label>
        <div class="segmented" role="radiogroup" aria-label="Ritmo do trailer">
          <button type="button" role="radio" [attr.aria-checked]="mode() === 'hype'" [class.active]="mode() === 'hype'" (click)="mode.set('hype')">⚡ LoopGate AI rápido</button>
          <button type="button" role="radio" [attr.aria-checked]="mode() === 'standard'" [class.active]="mode() === 'standard'" (click)="mode.set('standard')">Clássico</button>
        </div>
        <span class="hint">O rápido tem 9 a 12 cenas de menos de 1,3 s, estilo brainrot: em segundos a pessoa entende toda a sua página.</span>
      </div>

      <div class="field">
        <label for="ts-notes">Sobre o que é essa rede</label>
        <textarea id="ts-notes" name="notes" rows="4" maxlength="800" [ngModel]="notes()" (ngModelChange)="notes.set($event)" placeholder="Ex.: Posto bastidores dos meus projetos, dicas rápidas e lançamentos. Tom leve, visual limpo, público de designers e PMs."></textarea>
        <span class="hint">{{ notes().length }}/800 · Quanto mais específico, mais o trailer fica com a sua cara.</span>
      </div>

      @if (error(); as message) {
        <p class="error-box" role="alert">{{ message }}</p>
      }

      <div class="actions">
        @if (link().trailer) {
          <button type="button" class="btn btn-danger" (click)="remove.emit()" [disabled]="busy()">Remover trailer</button>
        }
        <span class="spacer"></span>
        <button type="button" class="btn btn-secondary" (click)="cancel.emit()" [disabled]="busy()">Fechar</button>
        <button type="button" class="btn btn-primary" (click)="generate.emit({ notes: notes().trim(), mode: mode() })" [disabled]="busy()">
          @if (busy()) {
            <span class="spinner small"></span> Gerando…
          } @else {
            ✦ {{ link().trailer ? 'Gerar de novo' : mode() === 'hype' ? 'Deixe com o LoopGate AI' : claude() ? 'Gerar com Claude' : 'Gerar trailer' }}
          }
        </button>
      </div>
    </div>
  `,
  styleUrl: './trailer-sheet.scss',
})
export class TrailerSheet {
  readonly link = input.required<Link>();
  readonly claude = input(false);
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly generate = output<{ notes: string; mode: 'standard' | 'hype' }>();
  readonly mode = signal<'standard' | 'hype'>('hype');
  readonly remove = output<void>();
  readonly cancel = output<void>();

  readonly notes = signal('');
  readonly meta = computed(() => platformMeta(this.link().platform));
  readonly previewLink = computed(() => ({
    id: this.link().id,
    platform: this.link().platform,
    label: this.link().label,
    handle: this.link().handle,
    url: this.link().url,
    tileSize: 'L' as const,
    preview: this.link().preview,
    trailer: this.link().trailer?.status === 'READY' ? this.link().trailer!.script : null,
  }));

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = inject(MotionService);

  constructor() {
    afterNextRender(() => {
      this.notes.set(this.link().trailer?.notes ?? '');
      if (this.link().trailer?.script?.mood && this.link().trailer!.script!.mood !== 'hype') this.mode.set('standard');
      if (this.motion.reducedMotion()) return;
      const root = this.host.nativeElement;
      const scrim = root.querySelector('.scrim');
      const sheet = root.querySelector('.sheet');
      if (scrim) animate(scrim, { opacity: [0, 1], duration: 300, ease: 'outQuad' });
      if (sheet) animate(sheet, { opacity: [0, 1], translateY: [80, 0], scale: [0.97, 1], duration: 700, ease: spring({ stiffness: 190, damping: 22 }) });
    });
  }
}
