import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import type { Writable } from 'node:stream';
import type { VariantConfig } from './worker.config.js';

const COLOR_ARGS = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
const FASTSTART_ARGS = [
  '-movflags',
  '+faststart+negative_cts_offsets',
  '-muxpreload',
  '0',
  '-muxdelay',
  '0',
  '-avoid_negative_ts',
  'make_zero',
];
const SILENT_AUDIO_ARGS = ['-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2'];

export interface FrameSink {
  write(frame: Buffer): Promise<void>;
}

export type FrameCodec = 'mjpeg' | 'png';

export interface DeliverableTarget {
  output: string;
  variant: VariantConfig;
}

export interface DeliverableOptions {
  ffmpegPath: string;
  fps: number;
  frameCodec: FrameCodec;
  threads: number;
  targets: DeliverableTarget[];
  thumbnail: string;
  signal: AbortSignal;
  produce: (sink: FrameSink) => Promise<void>;
}

export interface StreamProbe {
  durationMs: number;
  width: number;
  height: number;
  codec: string;
  profile: string;
  pixelFormat: string;
  fieldOrder: string;
  colorSpace: string;
  videoStartMs: number;
  audioCodec: string | null;
  audioChannels: number | null;
  audioSampleRate: number | null;
  audioStartMs: number;
}

function x264Params(gop: number): string {
  return [
    'colorprim=bt709',
    'transfer=bt709',
    'colormatrix=bt709',
    `keyint=${gop}`,
    `min-keyint=${gop}`,
    'no-open-gop=1',
    'scenecut=0',
  ].join(':');
}

function videoArgs(variant: VariantConfig, fps: number, threads: number): string[] {
  return [
    '-c:v',
    'libx264',
    '-preset',
    variant.preset,
    '-crf',
    String(variant.crf),
    '-profile:v',
    'high',
    '-level',
    '4.0',
    '-pix_fmt',
    'yuv420p',
    ...COLOR_ARGS,
    '-x264-params',
    x264Params(variant.gop),
    '-threads',
    String(threads),
    '-fps_mode',
    'cfr',
    '-r',
    String(fps),
  ];
}

function waitForExit(child: ChildProcess): Promise<number | null> {
  return new Promise<number | null>((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code) => resolve(code));
  });
}

export async function encodeDeliverables(options: DeliverableOptions): Promise<void> {
  if (options.targets.length === 0) {
    throw new Error('O encode foi chamado sem nenhuma saida para gerar');
  }
  const args = [
    '-hide_banner',
    '-nostdin',
    '-loglevel',
    'error',
    '-y',
    '-f',
    'image2pipe',
    '-c:v',
    options.frameCodec,
    '-framerate',
    String(options.fps),
    '-i',
    'pipe:0',
    '-f',
    'lavfi',
    '-i',
    'anullsrc=r=48000:cl=stereo',
  ];
  for (const target of options.targets) {
    args.push(
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      ...videoArgs(target.variant, options.fps, options.threads),
      ...SILENT_AUDIO_ARGS,
      '-shortest',
      ...FASTSTART_ARGS,
      target.output,
    );
  }
  args.push('-map', '0:v:0', '-frames:v', '1', '-an', '-q:v', '2', options.thumbnail);

  const child = spawn(options.ffmpegPath, args, { stdio: ['pipe', 'ignore', 'pipe'], signal: options.signal });
  const tail = { text: '' };
  child.stderr?.on('data', (chunk: Buffer) => {
    tail.text = `${tail.text}${chunk.toString('utf8')}`.slice(-4000);
  });
  const exit = waitForExit(child);
  const stdin = child.stdin as Writable;
  const pipe: { broken: Error | null } = { broken: null };
  stdin.on('error', (error: Error) => {
    pipe.broken = error;
  });

  const sink: FrameSink = {
    async write(frame: Buffer): Promise<void> {
      if (pipe.broken) {
        throw new Error(`O ffmpeg fechou a entrada de frames: ${tail.text.trim() || pipe.broken.message}`);
      }
      if (!stdin.write(frame)) await once(stdin, 'drain');
    },
  };

  try {
    await options.produce(sink);
    stdin.end();
  } catch (error) {
    stdin.destroy();
    child.kill('SIGKILL');
    await exit.catch(() => undefined);
    throw error;
  }

  const code = await exit;
  if (code !== 0) {
    throw new Error(`O ffmpeg das entregas saiu com codigo ${code ?? 'nulo'}: ${tail.text.trim()}`);
  }
}

interface FfprobeStream {
  codec_type?: string;
  codec_name?: string;
  profile?: string;
  width?: number;
  height?: number;
  pix_fmt?: string;
  field_order?: string;
  color_space?: string;
  channels?: number;
  sample_rate?: string;
  start_time?: string;
  duration?: string;
}

interface FfprobeOutput {
  streams?: FfprobeStream[];
  format?: { duration?: string };
}

function seconds(value: string | undefined): number {
  const parsed = Number.parseFloat(value ?? '');
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function probeOutput(ffprobePath: string, file: string): Promise<StreamProbe> {
  const stdout = await new Promise<string>((resolve, reject) => {
    execFile(
      ffprobePath,
      ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file],
      { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 },
      (error, out) => (error ? reject(error) : resolve(out)),
    );
  });
  const parsed = JSON.parse(stdout) as FfprobeOutput;
  const streams = parsed.streams ?? [];
  const video = streams.find((stream) => stream.codec_type === 'video');
  const audio = streams.find((stream) => stream.codec_type === 'audio');
  if (!video) throw new Error(`O arquivo ${file} saiu sem stream de video`);
  const durationSeconds = seconds(parsed.format?.duration) || seconds(video.duration);
  return {
    durationMs: Math.round(durationSeconds * 1000),
    width: video.width ?? 0,
    height: video.height ?? 0,
    codec: video.codec_name ?? 'desconhecido',
    profile: video.profile ?? 'desconhecido',
    pixelFormat: video.pix_fmt ?? 'desconhecido',
    fieldOrder: video.field_order ?? 'progressive',
    colorSpace: video.color_space ?? 'desconhecido',
    videoStartMs: Math.round(seconds(video.start_time) * 1000),
    audioCodec: audio?.codec_name ?? null,
    audioChannels: audio?.channels ?? null,
    audioSampleRate: audio?.sample_rate ? Number.parseInt(audio.sample_rate, 10) : null,
    audioStartMs: Math.round(seconds(audio?.start_time) * 1000),
  };
}
