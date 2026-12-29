import type { FilmAudioCue, FilmAudioMood, FilmAudioPlan } from '../../core/api/film.types';
import { beatMs, chordProgression, degreeToSemitone, frequency, voicing } from './music.theory';

export interface FilmAudioHooks {
  onStart?(engine: FilmAudioEngine): void | Promise<void>;
  onStop?(engine: FilmAudioEngine): void;
}

interface MoodVoice {
  padGain: number;
  padCutoff: number;
  padAttack: number;
  reverbSeconds: number;
  reverbMix: number;
  bassGain: number;
  bassPulse: boolean;
  arp: boolean;
  arpGain: number;
  shineGain: number;
}

interface TrackedSource {
  node: AudioScheduledSourceNode;
  endsAt: number;
}

const MOODS: Readonly<Record<FilmAudioMood, MoodVoice>> = {
  warm: { padGain: 0.3, padCutoff: 1100, padAttack: 1.5, reverbSeconds: 2.1, reverbMix: 0.26, bassGain: 0.26, bassPulse: false, arp: false, arpGain: 0, shineGain: 0.06 },
  airy: { padGain: 0.24, padCutoff: 2200, padAttack: 1.9, reverbSeconds: 2.8, reverbMix: 0.34, bassGain: 0.18, bassPulse: false, arp: true, arpGain: 0.12, shineGain: 0.1 },
  driving: { padGain: 0.22, padCutoff: 1600, padAttack: 0.7, reverbSeconds: 1.6, reverbMix: 0.2, bassGain: 0.32, bassPulse: true, arp: false, arpGain: 0, shineGain: 0.07 },
  minimal: { padGain: 0.26, padCutoff: 900, padAttack: 2.2, reverbSeconds: 2.4, reverbMix: 0.3, bassGain: 0.2, bassPulse: false, arp: false, arpGain: 0, shineGain: 0.04 },
  luxe: { padGain: 0.28, padCutoff: 1800, padAttack: 1.7, reverbSeconds: 3.2, reverbMix: 0.38, bassGain: 0.24, bassPulse: false, arp: true, arpGain: 0.13, shineGain: 0.11 },
  cinematic: { padGain: 0.3, padCutoff: 1400, padAttack: 1.2, reverbSeconds: 3, reverbMix: 0.36, bassGain: 0.34, bassPulse: true, arp: true, arpGain: 0.1, shineGain: 0.09 },
};

const OUTPUT_GAIN = 0.62;
const MUTE_RAMP = 0.18;
const LOOKAHEAD = 0.35;
const MIN_AHEAD = 0.02;
const CROSSFADE = 0.55;
const PRE_DELAY = 0.022;

function hashPalette(palette: readonly string[]): number {
  let hash = 0x811c9dc5;
  const source = palette.length ? palette.join('|') : 'loopgate';
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export class FilmAudioEngine {
  private readonly ctx: BaseAudioContext | null;
  private readonly target: AudioNode | null;
  private readonly plan: FilmAudioPlan;
  private readonly duration: number;
  private readonly hooks: FilmAudioHooks;
  private readonly voice: MoodVoice;
  private readonly seed: number;
  private readonly detune: number;
  private readonly bright: number;
  private readonly chords: number[][];

  private bus: GainNode | null = null;
  private dry: BiquadFilterNode | null = null;
  private press: DynamicsCompressorNode | null = null;
  private gate: GainNode | null = null;
  private out: GainNode | null = null;
  private send: GainNode | null = null;
  private preDelay: DelayNode | null = null;
  private verb: ConvolverNode | null = null;
  private verbReturn: GainNode | null = null;
  private cueSend: GainNode | null = null;

  private pinkBuffer: AudioBuffer | null = null;
  private whiteBuffer: AudioBuffer | null = null;
  private shaper: Float32Array<ArrayBuffer> | null = null;

  private sources: TrackedSource[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inert: boolean;
  private live = false;
  private silent = false;
  private cycleStart = 0;

  constructor(
    context: BaseAudioContext | null,
    destination: AudioNode | null,
    plan: FilmAudioPlan,
    durationMs: number,
    palette: readonly string[] = [],
    hooks: FilmAudioHooks = {},
  ) {
    this.ctx = context;
    this.target = destination;
    this.plan = plan;
    this.duration = Number.isFinite(durationMs) && durationMs > 0 ? clamp(durationMs, 2000, 20000) : 8000;
    this.hooks = hooks;
    this.voice = MOODS[plan?.mood] ?? MOODS.warm;
    this.seed = hashPalette(palette);
    const random = mulberry32(this.seed);
    this.detune = (random() * 2 - 1) * 9;
    this.bright = 0.85 + random() * 0.4;
    this.chords = chordProgression(plan?.mood ?? 'warm', plan?.scale ?? 'major');
    this.inert = !context || !destination;
    if (!this.inert) this.inert = !this.build();
  }

  get muted(): boolean {
    return this.silent;
  }

  get running(): boolean {
    return this.live;
  }

  setMuted(muted: boolean): void {
    this.silent = muted;
    if (this.inert || !this.ctx || !this.gate) return;
    try {
      const now = this.ctx.currentTime;
      const param = this.gate.gain;
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      param.linearRampToValueAtTime(muted ? 0 : 1, now + MUTE_RAMP);
    } catch {
      this.inert = true;
    }
  }

  async start(): Promise<void> {
    if (this.inert) return;
    try {
      await this.hooks.onStart?.(this);
    } catch {
      this.silent = true;
    }
    if (this.inert || this.live || !this.ctx) return;
    try {
      this.applyGate();
      this.cycleStart = this.ctx.currentTime + MIN_AHEAD;
      this.live = true;
      this.scheduleCycle(this.cycleStart);
      this.armLoop(this.cycleStart);
    } catch {
      this.panic();
    }
  }

  stop(): void {
    this.live = false;
    this.clearTimer();
    this.releaseSources();
    try {
      this.hooks.onStop?.(this);
    } catch {
      this.inert = true;
    }
  }

  seek(timeMs: number): void {
    if (this.inert || !this.live || !this.ctx) return;
    try {
      this.clearTimer();
      this.releaseSources();
      const offset = clamp(Number.isFinite(timeMs) ? timeMs : 0, 0, this.duration) / 1000;
      const start = this.ctx.currentTime - offset;
      this.cycleStart = start;
      this.scheduleCycle(start);
      this.armLoop(start);
    } catch {
      this.panic();
    }
  }

  dispose(): void {
    this.stop();
    this.inert = true;
    const nodes: (AudioNode | null)[] = [this.bus, this.dry, this.press, this.gate, this.out, this.send, this.preDelay, this.verb, this.verbReturn, this.cueSend];
    for (const node of nodes) {
      try {
        node?.disconnect();
      } catch {
        continue;
      }
    }
    this.bus = null;
    this.dry = null;
    this.press = null;
    this.gate = null;
    this.out = null;
    this.send = null;
    this.preDelay = null;
    this.verb = null;
    this.verbReturn = null;
    this.cueSend = null;
    this.pinkBuffer = null;
    this.whiteBuffer = null;
  }

  private build(): boolean {
    const ctx = this.ctx;
    const target = this.target;
    if (!ctx || !target) return false;
    try {
      this.bus = ctx.createGain();
      this.bus.gain.value = 1;
      this.dry = ctx.createBiquadFilter();
      this.dry.type = 'highpass';
      this.dry.frequency.value = 28;
      this.press = ctx.createDynamicsCompressor();
      this.press.threshold.value = -18;
      this.press.knee.value = 22;
      this.press.ratio.value = 3.2;
      this.press.attack.value = 0.006;
      this.press.release.value = 0.22;
      this.gate = ctx.createGain();
      this.gate.gain.value = this.silent ? 0 : 1;
      this.out = ctx.createGain();
      this.out.gain.value = OUTPUT_GAIN;

      this.bus.connect(this.dry);
      this.dry.connect(this.press);
      this.press.connect(this.gate);
      this.gate.connect(this.out);
      this.out.connect(target);

      this.send = ctx.createGain();
      this.send.gain.value = this.voice.reverbMix;
      this.cueSend = ctx.createGain();
      this.cueSend.gain.value = this.voice.reverbMix * 1.6;
      this.preDelay = ctx.createDelay(0.5);
      this.preDelay.delayTime.value = PRE_DELAY;
      this.verb = ctx.createConvolver();
      const impulse = this.impulse(this.voice.reverbSeconds);
      if (impulse) this.verb.buffer = impulse;
      this.verbReturn = ctx.createGain();
      this.verbReturn.gain.value = 0.9;

      this.bus.connect(this.send);
      this.send.connect(this.preDelay);
      this.cueSend.connect(this.preDelay);
      this.preDelay.connect(this.verb);
      this.verb.connect(this.verbReturn);
      this.verbReturn.connect(this.dry);
      return true;
    } catch {
      return false;
    }
  }

  private impulse(seconds: number): AudioBuffer | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    try {
      const rate = ctx.sampleRate || 44100;
      const length = Math.max(1, Math.floor(rate * seconds));
      const buffer = ctx.createBuffer(2, length, rate);
      const random = mulberry32(this.seed ^ 0x9e3779b9);
      const onset = Math.max(1, Math.floor(rate * 0.01));
      for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
        const data = buffer.getChannelData(channel);
        for (let index = 0; index < length; index += 1) {
          const decay = Math.exp((-index / length) * 5.2);
          const rise = index < onset ? index / onset : 1;
          data[index] = (random() * 2 - 1) * decay * rise;
        }
      }
      return buffer;
    } catch {
      return null;
    }
  }

  private noise(pink: boolean): AudioBuffer | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    if (pink && this.pinkBuffer) return this.pinkBuffer;
    if (!pink && this.whiteBuffer) return this.whiteBuffer;
    try {
      const rate = ctx.sampleRate || 44100;
      const length = Math.max(1, Math.floor(rate * 2));
      const buffer = ctx.createBuffer(1, length, rate);
      const data = buffer.getChannelData(0);
      const random = mulberry32(this.seed ^ (pink ? 0x5bf03635 : 0x27d4eb2f));
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let index = 0; index < length; index += 1) {
        const white = random() * 2 - 1;
        if (!pink) {
          data[index] = white;
          continue;
        }
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        data[index] = (b0 + b1 + b2 + white * 0.1848) * 0.22;
      }
      if (pink) this.pinkBuffer = buffer;
      else this.whiteBuffer = buffer;
      return buffer;
    } catch {
      return null;
    }
  }

  private curve(): Float32Array<ArrayBuffer> | null {
    if (this.shaper) return this.shaper;
    try {
      const size = 1024;
      const curve = new Float32Array(size);
      for (let index = 0; index < size; index += 1) {
        const x = (index / (size - 1)) * 2 - 1;
        curve[index] = Math.tanh(x * 1.8) * 0.82;
      }
      this.shaper = curve;
      return curve;
    } catch {
      return null;
    }
  }

  private applyGate(): void {
    if (!this.gate) return;
    try {
      this.gate.gain.value = this.silent ? 0 : 1;
    } catch {
      this.inert = true;
    }
  }

  private armLoop(cycleStart: number): void {
    if (!this.ctx || this.inert) return;
    const next = cycleStart + this.duration / 1000;
    const delay = Math.max(0, (next - LOOKAHEAD - this.ctx.currentTime) * 1000);
    this.timer = setTimeout(() => {
      this.timer = null;
      if (!this.live || this.inert) return;
      try {
        this.cycleStart = next;
        this.scheduleCycle(next);
        this.armLoop(next);
      } catch {
        this.panic();
      }
    }, delay);
  }

  private clearTimer(): void {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
  }

  private releaseSources(): void {
    const now = this.now();
    for (const entry of this.sources) {
      try {
        entry.node.stop(now);
      } catch {
        this.disconnectSource(entry.node);
        continue;
      }
      this.disconnectSource(entry.node);
    }
    this.sources = [];
  }

  private disconnectSource(node: AudioScheduledSourceNode): void {
    try {
      node.disconnect();
    } catch {
      return;
    }
  }

  private prune(): void {
    const now = this.now();
    this.sources = this.sources.filter((entry) => entry.endsAt > now - 0.5);
  }

  private track(node: AudioScheduledSourceNode, startAt: number, endsAt: number): void {
    try {
      node.start(startAt);
      node.stop(endsAt);
    } catch {
      return;
    }
    this.sources.push({ node, endsAt });
  }

  private now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  private scheduleCycle(cycleStart: number): void {
    if (!this.ctx || !this.bus || this.inert) return;
    this.prune();
    const seconds = this.duration / 1000;
    const segments = Math.max(1, this.chords.length);
    const segment = seconds / segments;
    for (let index = 0; index < segments; index += 1) {
      const at = cycleStart + index * segment;
      this.schedulePad(this.chords[index], at, segment);
      this.scheduleBass(this.chords[index], at, segment);
      if (this.voice.arp) this.scheduleArp(this.chords[index], at, segment);
    }
    for (const cue of this.plan?.cues ?? []) this.scheduleCue(cue, cycleStart);
  }

  private chordAt(offsetMs: number): number[] {
    const segments = Math.max(1, this.chords.length);
    const position = clamp(Number.isFinite(offsetMs) ? offsetMs : 0, 0, this.duration - 1) / this.duration;
    return this.chords[Math.min(segments - 1, Math.floor(position * segments))];
  }

  private schedulePad(chord: readonly number[], at: number, segment: number): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus || !chord) return;
    const end = at + segment + CROSSFADE;
    if (end <= this.now()) return;
    const from = Math.max(at - CROSSFADE * 0.6, this.now() + 0.005);
    const notes = voicing(chord, this.plan?.key ?? 'C', this.plan?.scale ?? 'major', 3);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.7;
    const cutoff = this.voice.padCutoff * this.bright;
    filter.frequency.setValueAtTime(Math.max(180, cutoff * 0.45), from);
    filter.frequency.linearRampToValueAtTime(cutoff, Math.min(end, from + this.voice.padAttack));
    filter.frequency.linearRampToValueAtTime(Math.max(180, cutoff * 0.6), end);
    const level = ctx.createGain();
    level.gain.setValueAtTime(0, from);
    level.gain.linearRampToValueAtTime(this.voice.padGain, Math.min(end, from + CROSSFADE));
    level.gain.setValueAtTime(this.voice.padGain, Math.max(from, end - CROSSFADE));
    level.gain.linearRampToValueAtTime(0, end);
    filter.connect(level);
    level.connect(bus);

    notes.forEach((hz, index) => {
      const low = ctx.createOscillator();
      low.type = index % 2 === 0 ? 'sawtooth' : 'triangle';
      low.frequency.value = hz;
      low.detune.value = this.detune * (index % 2 === 0 ? 1 : -1);
      low.connect(filter);
      this.track(low, from, end);

      const high = ctx.createOscillator();
      high.type = 'triangle';
      high.frequency.value = hz * 2;
      high.detune.value = -this.detune * 0.6;
      const shine = ctx.createGain();
      shine.gain.value = this.voice.shineGain;
      high.connect(shine);
      shine.connect(filter);
      this.track(high, from, end);
    });
  }

  private scheduleBass(chord: readonly number[], at: number, segment: number): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus || !chord?.length) return;
    const root = frequency(degreeToSemitone(chord[0], this.plan?.key ?? 'C', this.plan?.scale ?? 'major'), 1);
    const drive = ctx.createWaveShaper();
    const curve = this.curve();
    if (curve) drive.curve = curve;
    const body = ctx.createGain();
    body.gain.value = this.voice.bassGain;
    drive.connect(body);
    body.connect(bus);

    if (!this.voice.bassPulse) {
      const end = at + segment + 0.12;
      if (end <= this.now()) return;
      const from = Math.max(at - 0.05, this.now() + 0.005);
      const level = ctx.createGain();
      level.gain.setValueAtTime(0, from);
      level.gain.linearRampToValueAtTime(1, Math.min(end, from + 0.4));
      level.gain.setValueAtTime(1, Math.max(from, end - 0.3));
      level.gain.linearRampToValueAtTime(0, end);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = root;
      osc.connect(level);
      level.connect(drive);
      this.track(osc, from, end);
      return;
    }

    const step = beatMs(this.plan?.bpm ?? 90) / 1000;
    const pulses = Math.max(1, Math.floor(segment / step));
    for (let index = 0; index < pulses; index += 1) {
      const beat = at + index * step;
      const end = beat + Math.min(step * 0.9, 0.5);
      if (end <= this.now()) continue;
      const from = Math.max(beat, this.now() + 0.005);
      const level = ctx.createGain();
      level.gain.setValueAtTime(0, from);
      level.gain.linearRampToValueAtTime(1, from + 0.012);
      level.gain.exponentialRampToValueAtTime(0.0008, end);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(root * 1.08, from);
      osc.frequency.exponentialRampToValueAtTime(root, from + 0.09);
      osc.connect(level);
      level.connect(drive);
      this.track(osc, from, end);
    }
  }

  private scheduleArp(chord: readonly number[], at: number, segment: number): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (!ctx || !bus || !chord?.length) return;
    const notes = voicing(chord, this.plan?.key ?? 'C', this.plan?.scale ?? 'major', 5);
    const step = (beatMs(this.plan?.bpm ?? 90) / 1000) * 0.5;
    const span = Math.min(segment, step * 6);
    const lift = ctx.createBiquadFilter();
    lift.type = 'highpass';
    lift.frequency.value = 520 * this.bright;
    const echo = ctx.createDelay(1.5);
    echo.delayTime.value = Math.min(1.4, step * 1.5);
    const feedback = ctx.createGain();
    feedback.gain.value = 0.22;
    const echoLevel = ctx.createGain();
    echoLevel.gain.value = 0.4;
    const level = ctx.createGain();
    level.gain.value = this.voice.arpGain;
    lift.connect(level);
    lift.connect(echo);
    echo.connect(feedback);
    feedback.connect(echo);
    echo.connect(echoLevel);
    echoLevel.connect(level);
    level.connect(bus);

    const count = Math.max(1, Math.floor(span / step));
    for (let index = 0; index < count; index += 1) {
      const beat = at + index * step;
      const end = beat + step * 1.8;
      if (end <= this.now()) continue;
      const from = Math.max(beat, this.now() + 0.005);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, from);
      env.gain.linearRampToValueAtTime(1, from + 0.07);
      env.gain.exponentialRampToValueAtTime(0.0008, end);
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = notes[index % notes.length];
      osc.detune.value = this.detune * 0.4;
      osc.connect(env);
      env.connect(lift);
      this.track(osc, from, end);
    }
  }

  private pan(from: number, to: number, at: number, end: number): AudioNode | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    try {
      if (typeof ctx.createStereoPanner !== 'function') return null;
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(from, at);
      panner.pan.linearRampToValueAtTime(to, end);
      return panner;
    } catch {
      return null;
    }
  }

  private sink(node: AudioNode, extraVerb: boolean): void {
    if (extraVerb && this.cueSend) node.connect(this.cueSend);
    if (this.bus) node.connect(this.bus);
  }

  private scheduleCue(cue: FilmAudioCue, cycleStart: number): void {
    if (!this.ctx || !this.bus || !cue) return;
    const gain = clamp(Number.isFinite(cue.gain) ? cue.gain : 0.5, 0, 1);
    const at = cycleStart + clamp(Number.isFinite(cue.atMs) ? cue.atMs : 0, 0, this.duration) / 1000;
    switch (cue.type) {
      case 'whoosh':
        this.cueWhoosh(at, gain);
        return;
      case 'impact':
        this.cueImpact(at, gain);
        return;
      case 'shimmer':
        this.cueShimmer(at, gain, cue.atMs);
        return;
      case 'riser':
        this.cueRiser(at, gain);
        return;
      case 'click':
        this.cueClick(at, gain);
        return;
      case 'sub-drop':
        this.cueSubDrop(at, gain);
        return;
      case 'stinger':
        this.cueStinger(at, gain, cue.atMs);
        return;
      default:
        return;
    }
  }

  private cueWhoosh(at: number, gain: number): void {
    const ctx = this.ctx;
    const buffer = this.noise(true);
    if (!ctx || !buffer) return;
    const end = at + 0.9;
    if (end <= this.now()) return;
    const from = Math.max(at - 0.45, this.now() + 0.005);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 1.1;
    band.frequency.setValueAtTime(380, from);
    band.frequency.exponentialRampToValueAtTime(4200 * this.bright, Math.max(from + 0.01, at + 0.3));
    band.frequency.exponentialRampToValueAtTime(600, end);
    const level = ctx.createGain();
    level.gain.setValueAtTime(0, from);
    level.gain.linearRampToValueAtTime(0.34 * gain, Math.max(from + 0.01, at + 0.28));
    level.gain.exponentialRampToValueAtTime(0.0008, end);
    band.connect(level);
    const panner = this.pan(-0.85, 0.85, from, end);
    if (panner) {
      level.connect(panner);
      this.sink(panner, false);
    } else {
      this.sink(level, false);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(band);
    this.track(source, from, end);
  }

  private cueImpact(at: number, gain: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const end = at + 0.75;
    if (end <= this.now()) return;
    const from = Math.max(at, this.now() + 0.005);
    const buffer = this.noise(false);
    if (buffer) {
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.setValueAtTime(3200 * this.bright, from);
      tone.frequency.exponentialRampToValueAtTime(420, from + 0.18);
      const hit = ctx.createGain();
      hit.gain.setValueAtTime(0.5 * gain, from);
      hit.gain.exponentialRampToValueAtTime(0.0008, from + 0.22);
      tone.connect(hit);
      this.sink(hit, true);
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.connect(tone);
      this.track(noise, from, from + 0.25);
    }
    const body = ctx.createGain();
    body.gain.setValueAtTime(0.6 * gain, from);
    body.gain.exponentialRampToValueAtTime(0.0008, end);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(130, from);
    osc.frequency.exponentialRampToValueAtTime(42, from + 0.3);
    osc.connect(body);
    this.sink(body, true);
    this.track(osc, from, end);
  }

  private cueShimmer(at: number, gain: number, atMs: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const end = at + 2.4;
    if (end <= this.now()) return;
    const from = Math.max(at - 0.2, this.now() + 0.005);
    const notes = voicing(this.chordAt(atMs), this.plan?.key ?? 'C', this.plan?.scale ?? 'major', 6);
    const level = ctx.createGain();
    level.gain.setValueAtTime(0, from);
    level.gain.linearRampToValueAtTime(0.1 * gain, Math.max(from + 0.01, at + 0.5));
    level.gain.exponentialRampToValueAtTime(0.0008, end);
    const lift = ctx.createBiquadFilter();
    lift.type = 'highpass';
    lift.frequency.value = 1400;
    lift.connect(level);
    this.sink(level, true);
    notes.slice(0, 4).forEach((hz, index) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = hz * (index % 2 === 0 ? 1 : 1.5);
      osc.detune.value = this.detune * (index + 1) * 0.3;
      osc.connect(lift);
      this.track(osc, from, end);
    });
  }

  private cueRiser(at: number, gain: number): void {
    const ctx = this.ctx;
    const buffer = this.noise(true);
    if (!ctx || !buffer) return;
    if (at <= this.now() + 0.02) return;
    const from = Math.max(at - 1.4, this.now() + 0.005);
    const end = at + 0.12;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 2.4;
    band.frequency.setValueAtTime(420, from);
    band.frequency.exponentialRampToValueAtTime(6200 * this.bright, at);
    const level = ctx.createGain();
    level.gain.setValueAtTime(0.0008, from);
    level.gain.exponentialRampToValueAtTime(0.3 * gain + 0.0008, at);
    level.gain.exponentialRampToValueAtTime(0.0008, end);
    band.connect(level);
    this.sink(level, true);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(band);
    this.track(source, from, end);
  }

  private cueClick(at: number, gain: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const end = at + 0.1;
    if (end <= this.now()) return;
    const from = Math.max(at, this.now() + 0.005);
    const buffer = this.noise(false);
    if (buffer) {
      const snap = ctx.createBiquadFilter();
      snap.type = 'highpass';
      snap.frequency.value = 1800;
      const hit = ctx.createGain();
      hit.gain.setValueAtTime(0.24 * gain, from);
      hit.gain.exponentialRampToValueAtTime(0.0008, from + 0.035);
      snap.connect(hit);
      this.sink(hit, false);
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      noise.connect(snap);
      this.track(noise, from, from + 0.05);
    }
    const body = ctx.createGain();
    body.gain.setValueAtTime(0.16 * gain, from);
    body.gain.exponentialRampToValueAtTime(0.0008, end);
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 1240 * this.bright;
    osc.connect(body);
    this.sink(body, false);
    this.track(osc, from, end);
  }

  private cueSubDrop(at: number, gain: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const end = at + 0.85;
    if (end <= this.now()) return;
    const from = Math.max(at, this.now() + 0.005);
    const guard = ctx.createBiquadFilter();
    guard.type = 'highpass';
    guard.frequency.value = 32;
    const level = ctx.createGain();
    level.gain.setValueAtTime(0, from);
    level.gain.linearRampToValueAtTime(0.5 * gain, from + 0.03);
    level.gain.exponentialRampToValueAtTime(0.0008, end);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, from);
    osc.frequency.exponentialRampToValueAtTime(35, end);
    osc.connect(level);
    level.connect(guard);
    this.sink(guard, false);
    this.track(osc, from, end);
  }

  private cueStinger(at: number, gain: number, atMs: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const end = at + 2.8;
    if (end <= this.now()) return;
    const from = Math.max(at, this.now() + 0.005);
    const chord = this.chordAt(atMs);
    const key = this.plan?.key ?? 'C';
    const scale = this.plan?.scale ?? 'major';
    const notes = [...voicing(chord, key, scale, 3), ...voicing(chord, key, scale, 5)];
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.setValueAtTime(5200 * this.bright, from);
    tone.frequency.exponentialRampToValueAtTime(900, end);
    const level = ctx.createGain();
    level.gain.setValueAtTime(0, from);
    level.gain.linearRampToValueAtTime(0.22 * gain, from + 0.05);
    level.gain.exponentialRampToValueAtTime(0.0008, end);
    tone.connect(level);
    this.sink(level, true);
    notes.forEach((hz, index) => {
      const osc = ctx.createOscillator();
      osc.type = index % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.value = hz;
      osc.detune.value = this.detune * (index % 2 === 0 ? 1 : -1);
      osc.connect(tone);
      this.track(osc, from, end);
    });
  }

  private panic(): void {
    this.live = false;
    this.inert = true;
    this.clearTimer();
    try {
      this.releaseSources();
    } catch {
      this.sources = [];
    }
  }
}
