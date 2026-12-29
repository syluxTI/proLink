import { vi } from 'vitest';
import type { FilmAudioPlan } from '../../core/api/film.types';
import { FilmAudioEngine } from './film-audio.engine';
import { FilmAudioService } from './film-audio.service';

interface ParamCall {
  name: string;
  value: number;
  time: number;
}

class FakeParam {
  value = 0;
  readonly calls: ParamCall[] = [];

  setValueAtTime(value: number, time: number): FakeParam {
    this.value = value;
    this.calls.push({ name: 'setValueAtTime', value, time });
    return this;
  }

  linearRampToValueAtTime(value: number, time: number): FakeParam {
    this.calls.push({ name: 'linearRampToValueAtTime', value, time });
    return this;
  }

  exponentialRampToValueAtTime(value: number, time: number): FakeParam {
    this.calls.push({ name: 'exponentialRampToValueAtTime', value, time });
    return this;
  }

  cancelScheduledValues(time: number): FakeParam {
    this.calls.push({ name: 'cancelScheduledValues', value: 0, time });
    return this;
  }
}

class FakeNode {
  readonly kind: string;
  readonly params: FakeParam[] = [];
  readonly targets: unknown[] = [];
  disconnects = 0;
  starts: number[] = [];
  stops: number[] = [];

  constructor(kind: string) {
    this.kind = kind;
  }

  protected param(): FakeParam {
    const created = new FakeParam();
    this.params.push(created);
    return created;
  }

  connect(target: unknown): unknown {
    this.targets.push(target);
    return target;
  }

  disconnect(): void {
    this.disconnects += 1;
  }

  start(at: number): void {
    this.starts.push(at);
  }

  stop(at: number): void {
    this.stops.push(at);
  }
}

class FakeGain extends FakeNode {
  readonly gain = this.param();
}

class FakeOscillator extends FakeNode {
  type = 'sine';
  readonly frequency = this.param();
  readonly detune = this.param();
}

class FakeBufferSource extends FakeNode {
  buffer: unknown = null;
  loop = false;
}

class FakeBiquad extends FakeNode {
  type = 'lowpass';
  readonly frequency = this.param();
  readonly Q = this.param();
  readonly gain = this.param();
}

class FakeDelay extends FakeNode {
  readonly delayTime = this.param();
}

class FakeConvolver extends FakeNode {
  buffer: unknown = null;
}

class FakeShaper extends FakeNode {
  curve: Float32Array | null = null;
}

class FakePanner extends FakeNode {
  readonly pan = this.param();
}

class FakeCompressor extends FakeNode {
  readonly threshold = this.param();
  readonly knee = this.param();
  readonly ratio = this.param();
  readonly attack = this.param();
  readonly release = this.param();
}

class FakeBuffer {
  readonly numberOfChannels: number;
  readonly length: number;
  readonly sampleRate: number;
  private readonly channels: Float32Array[];

  constructor(channels: number, length: number, sampleRate: number) {
    this.numberOfChannels = channels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.channels = Array.from({ length: channels }, () => new Float32Array(length));
  }

  getChannelData(index: number): Float32Array {
    return this.channels[index];
  }
}

let lastContext: FakeContext | null = null;
let resumeFails = false;

class FakeContext {
  currentTime = 0;
  sampleRate = 8000;
  state = 'suspended';
  resumes = 0;
  readonly destination = new FakeNode('destination');
  readonly created: FakeNode[] = [];

  constructor() {
    lastContext = this;
  }

  private add<T extends FakeNode>(node: T): T {
    this.created.push(node);
    return node;
  }

  resume(): Promise<void> {
    this.resumes += 1;
    if (resumeFails) return Promise.reject(new Error('gesto ausente'));
    this.state = 'running';
    return Promise.resolve();
  }

  createGain(): FakeGain {
    return this.add(new FakeGain('gain'));
  }

  createOscillator(): FakeOscillator {
    return this.add(new FakeOscillator('oscillator'));
  }

  createBufferSource(): FakeBufferSource {
    return this.add(new FakeBufferSource('buffer-source'));
  }

  createBiquadFilter(): FakeBiquad {
    return this.add(new FakeBiquad('biquad'));
  }

  createDelay(): FakeDelay {
    return this.add(new FakeDelay('delay'));
  }

  createConvolver(): FakeConvolver {
    return this.add(new FakeConvolver('convolver'));
  }

  createWaveShaper(): FakeShaper {
    return this.add(new FakeShaper('shaper'));
  }

  createStereoPanner(): FakePanner {
    return this.add(new FakePanner('panner'));
  }

  createDynamicsCompressor(): FakeCompressor {
    return this.add(new FakeCompressor('compressor'));
  }

  createBuffer(channels: number, length: number, sampleRate: number): FakeBuffer {
    return new FakeBuffer(channels, length, sampleRate);
  }
}

const PALETTE = ['#0066FF', '#120C2E', '#F2F2F7'];

function plan(mood: FilmAudioPlan['mood'] = 'cinematic'): FilmAudioPlan {
  return {
    mood,
    bpm: 96,
    key: 'D',
    scale: 'minor',
    cues: [
      { atMs: 2000, type: 'riser', gain: 0.6 },
      { atMs: 3200, type: 'impact', gain: 0.9 },
      { atMs: 3600, type: 'whoosh', gain: 0.5 },
      { atMs: 4200, type: 'shimmer', gain: 0.7 },
      { atMs: 5000, type: 'click', gain: 0.4 },
      { atMs: 6000, type: 'sub-drop', gain: 0.8 },
      { atMs: 7400, type: 'stinger', gain: 0.9 },
    ],
  };
}

function engineWith(context: FakeContext, mood: FilmAudioPlan['mood'] = 'cinematic'): FilmAudioEngine {
  return new FilmAudioEngine(context as unknown as AudioContext, context.destination as unknown as AudioNode, plan(mood), 8000, PALETTE);
}

function count(context: FakeContext, kind: string): number {
  return context.created.filter((node) => node.kind === kind).length;
}

function hasRamp(context: FakeContext, value: number, time: number): boolean {
  return context.created.some((node) =>
    node.params.some((param) => param.calls.some((call) => call.name === 'linearRampToValueAtTime' && call.value === value && Math.abs(call.time - time) < 1e-6)),
  );
}

const view = window as unknown as Record<string, unknown>;
let storageDescriptor: PropertyDescriptor | undefined;

beforeEach(() => {
  lastContext = null;
  resumeFails = false;
  storageDescriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
  try {
    window.localStorage.clear();
  } catch {
    lastContext = null;
  }
  view['AudioContext'] = FakeContext;
  delete view['webkitAudioContext'];
});

afterEach(() => {
  vi.useRealTimers();
  delete view['AudioContext'];
  if (storageDescriptor) Object.defineProperty(window, 'localStorage', storageDescriptor);
});

describe('motor de audio do filme', () => {
  it('sem contexto o motor fica inerte e nunca lanca', async () => {
    const engine = new FilmAudioEngine(null, null, plan(), 8000, PALETTE);
    await engine.start();
    engine.setMuted(true);
    engine.seek(1200);
    engine.stop();
    engine.dispose();
    expect(engine.running).toBe(false);
  });

  it('monta compressor, passa-alta, convolver e ganho de saida no barramento', () => {
    const context = new FakeContext();
    engineWith(context);
    expect(count(context, 'compressor')).toBe(1);
    expect(count(context, 'convolver')).toBe(1);
    const highpass = context.created.find((node) => node.kind === 'biquad') as FakeBiquad;
    expect(highpass.type).toBe('highpass');
    expect(highpass.frequency.value).toBe(28);
    const output = context.created.filter((node) => node.kind === 'gain') as FakeGain[];
    expect(output.some((gain) => gain.gain.value > 0.5 && gain.gain.value <= 0.7)).toBe(true);
    for (const gain of output) expect(gain.gain.value).toBeLessThanOrEqual(1);
  });

  it('o mudo faz rampa de 180 ms em vez de cortar seco', () => {
    const context = new FakeContext();
    const engine = engineWith(context);
    context.currentTime = 2;
    engine.setMuted(true);
    expect(engine.muted).toBe(true);
    expect(hasRamp(context, 0, 2.18)).toBe(true);
    context.currentTime = 4;
    engine.setMuted(false);
    expect(hasRamp(context, 1, 4.18)).toBe(true);
    expect(engine.muted).toBe(false);
    engine.dispose();
  });

  it('agenda o ciclo com trilha e sonoplastia e reagenda o proximo antes do fim', async () => {
    vi.useFakeTimers();
    const context = new FakeContext();
    const engine = engineWith(context);
    await engine.start();
    expect(engine.running).toBe(true);
    const first = count(context, 'oscillator');
    expect(first).toBeGreaterThan(0);
    expect(count(context, 'buffer-source')).toBeGreaterThan(0);
    expect(count(context, 'panner')).toBe(1);
    vi.advanceTimersByTime(30000);
    expect(count(context, 'oscillator')).toBeGreaterThan(first);
    engine.dispose();
  });

  it('parar cancela o temporizador e solta as fontes', async () => {
    vi.useFakeTimers();
    const context = new FakeContext();
    const engine = engineWith(context);
    await engine.start();
    const scheduled = count(context, 'oscillator');
    engine.stop();
    expect(engine.running).toBe(false);
    const sources = context.created.filter((node) => node.kind === 'oscillator');
    expect(sources.every((node) => node.stops.length >= 2)).toBe(true);
    expect(sources.every((node) => node.disconnects > 0)).toBe(true);
    vi.advanceTimersByTime(60000);
    expect(count(context, 'oscillator')).toBe(scheduled);
  });

  it('descartar desconecta o grafo e deixa o motor inerte', async () => {
    vi.useFakeTimers();
    const context = new FakeContext();
    const engine = engineWith(context);
    await engine.start();
    const before = context.created.reduce((total, node) => total + node.disconnects, 0);
    engine.dispose();
    const after = context.created.reduce((total, node) => total + node.disconnects, 0);
    expect(after - before).toBeGreaterThanOrEqual(10);
    const created = count(context, 'oscillator');
    await engine.start();
    vi.advanceTimersByTime(60000);
    expect(engine.running).toBe(false);
    expect(count(context, 'oscillator')).toBe(created);
  });

  it('buscar um ponto do filme reagenda sem lancar', async () => {
    vi.useFakeTimers();
    const context = new FakeContext();
    const engine = engineWith(context, 'luxe');
    await engine.start();
    context.currentTime = 3;
    const before = count(context, 'oscillator');
    engine.seek(3000);
    expect(engine.running).toBe(true);
    expect(count(context, 'oscillator')).toBeGreaterThan(before);
    engine.dispose();
  });
});

describe('servico de audio do filme', () => {
  it('sem Web Audio o servico entrega motor inerte', async () => {
    delete view['AudioContext'];
    const service = new FilmAudioService();
    expect(service.supported).toBe(false);
    const engine = service.create(plan(), 8000, PALETTE);
    await engine.start();
    expect(engine.running).toBe(false);
  });

  it('aceita o prefixo webkit como suporte', () => {
    delete view['AudioContext'];
    view['webkitAudioContext'] = FakeContext;
    const service = new FilmAudioService();
    expect(service.supported).toBe(true);
    delete view['webkitAudioContext'];
  });

  it('apenas um motor fica audivel por vez', async () => {
    vi.useFakeTimers();
    const service = new FilmAudioService();
    const first = service.create(plan(), 8000, PALETTE);
    const second = service.create(plan('airy'), 8000, PALETTE);
    await first.start();
    expect(first.running).toBe(true);
    await second.start();
    expect(first.running).toBe(false);
    expect(first.muted).toBe(true);
    expect(second.running).toBe(true);
    second.dispose();
    first.dispose();
  });

  it('o contexto so e retomado no gesto e o bloqueio deixa o motor silencioso', async () => {
    vi.useFakeTimers();
    resumeFails = true;
    const service = new FilmAudioService();
    const engine = service.create(plan(), 8000, PALETTE);
    expect(lastContext?.resumes).toBe(0);
    await engine.start();
    expect(lastContext?.resumes).toBe(1);
    expect(service.muted()).toBe(true);
    expect(engine.muted).toBe(true);
    expect(engine.running).toBe(true);
    engine.dispose();
  });

  it('le e grava a preferencia de mudo no localStorage', () => {
    window.localStorage.setItem('loopgate:film-audio-muted', 'true');
    const service = new FilmAudioService();
    expect(service.muted()).toBe(true);
    service.toggleMuted();
    expect(service.muted()).toBe(false);
    expect(window.localStorage.getItem('loopgate:film-audio-muted')).toBe('false');
    service.setMuted(true);
    expect(window.localStorage.getItem('loopgate:film-audio-muted')).toBe('true');
  });

  it('localStorage indisponivel nao quebra o servico', () => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get: () => ({
        getItem: () => {
          throw new Error('bloqueado');
        },
        setItem: () => {
          throw new Error('bloqueado');
        },
      }),
    });
    const service = new FilmAudioService();
    expect(service.muted()).toBe(false);
    service.setMuted(true);
    expect(service.muted()).toBe(true);
  });

  it('o mudo global alcanca todos os motores vivos', async () => {
    vi.useFakeTimers();
    const service = new FilmAudioService();
    const engine = service.create(plan(), 8000, PALETTE);
    await engine.start();
    service.setMuted(true);
    expect(engine.muted).toBe(true);
    service.setMuted(false);
    expect(engine.muted).toBe(false);
    engine.dispose();
  });
});
