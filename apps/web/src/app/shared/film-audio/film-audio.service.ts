import { Injectable, signal } from '@angular/core';
import type { FilmAudioPlan } from '../../core/api/film.types';
import { FilmAudioEngine } from './film-audio.engine';

export { FilmAudioEngine } from './film-audio.engine';
export type { FilmAudioHooks } from './film-audio.engine';

const STORAGE_KEY = 'loopgate:film-audio-muted';

type ContextFactory = new () => AudioContext;

interface AudioWindow extends Window {
  AudioContext?: ContextFactory;
  webkitAudioContext?: ContextFactory;
}

function audioWindow(): AudioWindow | null {
  return typeof window === 'undefined' ? null : (window as AudioWindow);
}

function contextFactory(): ContextFactory | null {
  const view = audioWindow();
  if (!view) return null;
  return view.AudioContext ?? view.webkitAudioContext ?? null;
}

@Injectable({ providedIn: 'root' })
export class FilmAudioService {
  readonly supported = contextFactory() !== null;

  private readonly silent = signal(this.restore());
  private readonly engines = new Set<FilmAudioEngine>();
  private context: AudioContext | null = null;

  readonly muted = this.silent.asReadonly();

  create(plan: FilmAudioPlan, durationMs: number, palette: readonly string[]): FilmAudioEngine {
    if (!this.supported) return new FilmAudioEngine(null, null, plan, durationMs, palette);
    const context = this.ensureContext();
    if (!context) return new FilmAudioEngine(null, null, plan, durationMs, palette);
    const engine = new FilmAudioEngine(context, context.destination, plan, durationMs, palette, {
      onStart: (started) => this.claim(started),
      onStop: (stopped) => this.release(stopped),
    });
    engine.setMuted(this.silent());
    this.engines.add(engine);
    return engine;
  }

  toggleMuted(): void {
    this.setMuted(!this.silent());
  }

  setMuted(muted: boolean): void {
    this.silent.set(muted);
    this.persist(muted);
    for (const engine of this.engines) engine.setMuted(muted);
  }

  private async claim(engine: FilmAudioEngine): Promise<void> {
    for (const other of this.engines) {
      if (other === engine) continue;
      other.setMuted(true);
      other.stop();
    }
    this.engines.add(engine);
    engine.setMuted(this.silent());
    await this.resume();
  }

  private release(engine: FilmAudioEngine): void {
    this.engines.delete(engine);
  }

  private async resume(): Promise<void> {
    const context = this.context;
    if (!context) return;
    if (this.phase(context) === 'running') return;
    try {
      await context.resume();
    } catch {
      this.setMuted(true);
      return;
    }
    if (this.phase(context) !== 'running') this.setMuted(true);
  }

  private phase(context: AudioContext): string {
    return context.state as string;
  }

  private ensureContext(): AudioContext | null {
    if (this.context) return this.context;
    const factory = contextFactory();
    if (!factory) return null;
    try {
      this.context = new factory();
    } catch {
      this.context = null;
    }
    return this.context;
  }

  private restore(): boolean {
    try {
      return audioWindow()?.localStorage.getItem(STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  private persist(muted: boolean): void {
    try {
      audioWindow()?.localStorage.setItem(STORAGE_KEY, muted ? 'true' : 'false');
    } catch {
      return;
    }
  }
}
