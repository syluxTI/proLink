import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterRenderEffect, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { animate, utils } from 'animejs';
import { MotionService } from '../../core/motion/motion';

const LINE_MS = 260;
const FRAME_MS = 420;
const CONTENT_MS = 220;
const CLOSE_FRAME_MS = 300;
const CLOSE_LINE_MS = 200;
const SHUT = 0.014;

type Shot = ReturnType<typeof animate>;

@Component({
  selector: 'app-tv-reveal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (mounted()) {
      <div class="stage" [style.aspect-ratio]="ratio()">
        <div class="frame" #frame>
          <div class="screen" #screen>
            <ng-content />
          </div>
          <span class="flash" #flash aria-hidden="true"></span>
        </div>
        <span class="beam" #beam aria-hidden="true"></span>
      </div>
    }
  `,
  styleUrl: './tv-reveal.scss',
})
export class TvReveal {
  readonly open = input(false);
  readonly ratio = input('4 / 5');

  private readonly motion = inject(MotionService);
  private readonly frameRef = viewChild<ElementRef<HTMLElement>>('frame');
  private readonly screenRef = viewChild<ElementRef<HTMLElement>>('screen');
  private readonly beamRef = viewChild<ElementRef<HTMLElement>>('beam');
  private readonly flashRef = viewChild<ElementRef<HTMLElement>>('flash');

  readonly mounted = signal(false);

  private shots: Shot[] = [];
  private token = 0;
  private playing: boolean | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());

    effect(() => {
      if (this.open()) this.mounted.set(true);
    });

    afterRenderEffect(() => {
      const open = this.open();
      const ready = !!this.frameRef();
      untracked(() => {
        if (!ready || this.playing === open) return;
        this.playing = open;
        if (open) this.playOpen();
        else this.playClose();
      });
    });
  }

  private playOpen(): void {
    const frame = this.frameRef()?.nativeElement;
    const screen = this.screenRef()?.nativeElement;
    const beam = this.beamRef()?.nativeElement;
    const flash = this.flashRef()?.nativeElement;
    if (!frame || !screen || !beam || !flash) return;

    this.stop();
    const token = ++this.token;

    if (this.motion.reducedMotion()) {
      utils.set(frame, { scaleY: 1 });
      utils.set(screen, { opacity: 1 });
      utils.set(beam, { scaleX: 0, opacity: 0 });
      utils.set(flash, { opacity: 0 });
      return;
    }

    utils.set(frame, { scaleY: SHUT });
    utils.set(screen, { opacity: 0 });
    utils.set(beam, { scaleX: 0, opacity: 1 });
    utils.set(flash, { opacity: 0 });

    this.shots.push(
      animate(beam, {
        scaleX: [0, 1],
        duration: LINE_MS,
        ease: 'outExpo',
        onComplete: () => {
          if (token !== this.token) return;
          this.shots.push(
            animate(frame, {
              scaleY: [SHUT, 1],
              duration: FRAME_MS,
              ease: 'outBack(1.45)',
              onComplete: () => {
                if (token !== this.token) return;
                this.shots.push(animate(screen, { opacity: [0, 1], duration: CONTENT_MS, ease: 'outQuad' }));
              },
            }),
            animate(beam, { opacity: [1, 0], duration: 240, ease: 'outQuad' }),
            animate(flash, { opacity: [0.9, 0], duration: 540, ease: 'outQuad' }),
          );
        },
      }),
    );
  }

  private playClose(): void {
    const frame = this.frameRef()?.nativeElement;
    const screen = this.screenRef()?.nativeElement;
    const beam = this.beamRef()?.nativeElement;
    const flash = this.flashRef()?.nativeElement;
    if (!frame || !screen || !beam || !flash) {
      this.mounted.set(false);
      return;
    }

    this.stop();
    const token = ++this.token;

    if (this.motion.reducedMotion()) {
      this.mounted.set(false);
      return;
    }

    utils.set(beam, { scaleX: 1, opacity: 0 });

    this.shots.push(
      animate(screen, { opacity: 0, duration: 140, ease: 'inQuad' }),
      animate(flash, { opacity: [0, 0.5], duration: CLOSE_FRAME_MS, ease: 'inQuad' }),
      animate(beam, { opacity: [0, 1], duration: CLOSE_FRAME_MS, ease: 'inQuad' }),
      animate(frame, {
        scaleY: SHUT,
        duration: CLOSE_FRAME_MS,
        ease: 'inQuad',
        onComplete: () => {
          if (token !== this.token) return;
          utils.set(flash, { opacity: 0 });
          this.shots.push(
            animate(beam, {
              scaleX: 0,
              opacity: [1, 0],
              duration: CLOSE_LINE_MS,
              ease: 'inQuad',
              onComplete: () => {
                if (token !== this.token) return;
                this.mounted.set(false);
              },
            }),
          );
        },
      }),
    );
  }

  private stop(): void {
    for (const shot of this.shots) shot.pause();
    this.shots = [];
  }
}
