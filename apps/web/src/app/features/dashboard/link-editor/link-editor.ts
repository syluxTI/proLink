import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, afterRenderEffect, computed, inject, input, output, signal, untracked } from '@angular/core';
import { animate, spring, stagger, utils } from 'animejs';
import { MotionService } from '../../../core/motion/motion';
import { FormsModule } from '@angular/forms';
import type { CreateLinkPayload, Link, Platform } from '../../../core/api/api.types';
import { PLATFORM_LIST, platformMeta } from '../../../core/platforms/platforms';
import { PlatformIcon } from '../../../shared/platform-icon/platform-icon';
import { ImagePicker } from '../../../shared/image-picker/image-picker';

export interface LinkEditorResult {
  payload: CreateLinkPayload;
  id: string | null;
  generateTrailer?: boolean;
}

@Component({
  selector: 'app-link-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, PlatformIcon, ImagePicker],
  host: {
    '(keydown.escape)': 'cancel.emit()',
  },
  template: `
    <div class="scrim" (click)="cancel.emit()"></div>
    <div class="sheet" role="dialog" aria-modal="true" [attr.aria-label]="link() ? 'Editar link' : 'Adicionar rede'">
      <span class="grabber" aria-hidden="true"></span>
      @if (!platform()) {
        <h2>Qual rede você quer adicionar?</h2>
        <div class="platform-grid">
          @for (item of platforms; track item.key) {
            <button type="button" class="platform" (click)="choose(item.key)">
              <app-platform-icon [platform]="item.key" [size]="52" />
              <span>{{ item.name }}</span>
            </button>
          }
        </div>
      } @else {
        <form (ngSubmit)="submit()" class="form">
          <div class="head">
            @if (!link()) {
              <button type="button" class="back" (click)="platform.set(null)" aria-label="Voltar para a lista de redes">‹</button>
            }
            <app-platform-icon [platform]="platform()!" [size]="44" />
            <div>
              <h2>{{ meta().name }}</h2>
              <p class="muted small">{{ link() ? 'Edite os dados do link.' : 'Preencha os dados do link.' }}</p>
            </div>
          </div>

          @if (meta().acceptsHandle) {
            <div class="field">
              <label for="le-handle">{{ platform() === 'WHATSAPP' ? 'Número com DDI' : platform() === 'EMAIL' ? 'E-mail' : 'Usuário' }}</label>
              <div class="prefixed">
                @if (meta().prefix) {
                  <span class="prefix">{{ meta().prefix }}</span>
                }
                <input id="le-handle" name="handle" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" [ngModel]="handle()" (ngModelChange)="handle.set($event)" [placeholder]="meta().handlePlaceholder" />
              </div>
              @if (platform() !== 'EMAIL') {
                <span class="hint">Geramos a URL automaticamente. Se preferir, informe a URL completa abaixo.</span>
              }
            </div>
          }

          @if (platform() !== 'EMAIL') {
            <div class="field">
              <label for="le-url">URL {{ meta().acceptsHandle ? '(opcional)' : '' }}</label>
              <input id="le-url" name="url" type="url" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" [ngModel]="url()" (ngModelChange)="url.set($event)" [placeholder]="meta().urlPlaceholder" />
            </div>
          }

          <div class="field">
            <label>Capa da telinha <span class="opt">opcional</span></label>
            <app-image-picker kind="cover" placeholder="Imagem ou vídeo da telinha" [allowVideo]="true" [value]="cover()" [muted]="coverMuted()" (valueChange)="cover.set($event)" (mutedChange)="coverMuted.set($event)">
              <button type="button" class="btn btn-sm loopgate-ai" (click)="submit(true)" [disabled]="!canSubmit() || busy()" title="O LoopGate AI acessa o link, analisa o conteúdo e monta um trailer ultrarrápido">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 4.6L18.5 9.4l-4.7 1.8L12 16l-1.8-4.8L5.5 9.4l4.7-1.8L12 3zm6.5 10l.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9.9-2.3z" fill="currentColor"/></svg>
                Deixe com o LoopGate AI
              </button>
            </app-image-picker>
            <span class="hint">Vídeo de até 10 s roda em loop na telinha; o botão de áudio define se toca com som. Ou deixe o LoopGate AI analisar o link e criar um trailer ultrarrápido.</span>
          </div>

          <div class="field">
            <label for="le-label">Nome do botão <span class="opt">opcional</span></label>
            <input id="le-label" name="label" type="text" maxlength="60" [ngModel]="label()" (ngModelChange)="label.set($event)" [placeholder]="meta().name" />
          </div>

          @if (error(); as message) {
            <p class="error-box" role="alert">{{ message }}</p>
          }

          <div class="actions">
            <button type="button" class="btn btn-secondary" (click)="cancel.emit()">Cancelar</button>
            <button type="submit" class="btn btn-primary" [disabled]="!canSubmit() || busy()">{{ busy() ? 'Salvando…' : link() ? 'Salvar' : 'Adicionar' }}</button>
          </div>
        </form>
      }
    </div>
  `,
  styleUrl: './link-editor.scss',
})
export class LinkEditor {
  readonly link = input<Link | null>(null);
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly save = output<LinkEditorResult>();
  readonly cancel = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = inject(MotionService);

  readonly platforms = PLATFORM_LIST;
  readonly platform = signal<Platform | null>(null);
  readonly handle = signal('');
  readonly url = signal('');
  readonly label = signal('');
  readonly cover = signal<string | null>(null);
  readonly coverMuted = signal(true);

  readonly meta = computed(() => platformMeta(this.platform() ?? 'CUSTOM'));
  readonly canSubmit = computed(() => {
    const platform = this.platform();
    if (!platform) return false;
    if (platform === 'EMAIL') return this.handle().trim().length > 3;
    return this.handle().trim().length > 0 || this.url().trim().length > 0;
  });

  constructor() {
    afterNextRender(() => {
      if (this.motion.reducedMotion()) return;
      const root = this.host.nativeElement;
      const scrim = root.querySelector('.scrim');
      const sheet = root.querySelector('.sheet');
      if (scrim) animate(scrim, { opacity: [0, 1], duration: 300, ease: 'outQuad' });
      if (sheet) animate(sheet, { opacity: [0, 1], translateY: [80, 0], scale: [0.97, 1], duration: 700, ease: spring({ stiffness: 190, damping: 22 }) });
    });
    afterRenderEffect(() => {
      const platform = this.platform();
      untracked(() => {
        if (this.motion.reducedMotion()) return;
        const root = this.host.nativeElement;
        if (!platform) {
          const items = root.querySelectorAll('.platform');
          if (items.length === 0) return;
          utils.set(items, { opacity: 0 });
          animate(items, { opacity: [0, 1], scale: [0.7, 1], delay: stagger(18, { grid: [5, 5], from: 'first' }), duration: 500, ease: 'outBack' });
        } else {
          const fields = root.querySelectorAll('.form > *');
          if (fields.length === 0) return;
          utils.set(fields, { opacity: 0 });
          animate(fields, { opacity: [0, 1], translateY: [12, 0], delay: stagger(50), duration: 450, ease: 'outCubic' });
        }
      });
    });
  }

  ngOnInit(): void {
    const existing = this.link();
    if (existing) {
      this.platform.set(existing.platform);
      this.handle.set(existing.handle ?? '');
      this.url.set(existing.handle ? '' : existing.url);
      this.label.set(existing.label ?? '');
      this.cover.set(existing.coverUrl ?? null);
      this.coverMuted.set(existing.coverMuted ?? true);
    }
  }

  choose(platform: Platform): void {
    this.platform.set(platform);
    this.handle.set('');
    this.url.set('');
  }

  submit(generateTrailer = false): void {
    const platform = this.platform();
    if (!platform || !this.canSubmit()) return;
    const payload: CreateLinkPayload = { platform };
    const handle = this.handle().trim();
    const url = this.url().trim();
    const label = this.label().trim();
    if (handle) payload.handle = handle;
    if (url && platform !== 'EMAIL') payload.url = url;
    if (label) payload.label = label;
    payload.coverUrl = this.cover();
    payload.coverType = this.cover() && /\.(mp4|webm|mov)(\?|#|$)/i.test(this.cover()!) ? 'VIDEO' : 'IMAGE';
    payload.coverMuted = this.coverMuted();
    this.save.emit({ payload, id: this.link()?.id ?? null, generateTrailer });
  }
}
