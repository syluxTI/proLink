import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface VideoProbe {
  container: 'mp4' | 'webm';
  durationSeconds: number | null;
}

export function detectVideoContainer(buffer: Buffer): VideoProbe['container'] | null {
  if (buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp') return 'mp4';
  if (buffer.length >= 4 && buffer.readUInt32BE(0) === 0x1a45dfa3) return 'webm';
  return null;
}

function mp4Duration(buffer: Buffer): number | null {
  const index = buffer.indexOf('mvhd', 0, 'ascii');
  if (index < 0 || index + 32 > buffer.length) return null;
  const version = buffer[index + 4];
  if (version === 1) {
    if (index + 36 > buffer.length) return null;
    const timescale = buffer.readUInt32BE(index + 24);
    const duration = Number(buffer.readBigUInt64BE(index + 28));
    return timescale > 0 ? duration / timescale : null;
  }
  const timescale = buffer.readUInt32BE(index + 16);
  const duration = buffer.readUInt32BE(index + 20);
  return timescale > 0 ? duration / timescale : null;
}

function webmDuration(buffer: Buffer): number | null {
  const limit = Math.min(buffer.length, 4 * 1024 * 1024);
  let timecodeScale = 1_000_000;
  let duration: number | null = null;
  for (let i = 0; i < limit - 10; i++) {
    if (buffer[i] === 0x2a && buffer[i + 1] === 0xd7 && buffer[i + 2] === 0xb1) {
      const size = buffer[i + 3]! & 0x7f;
      if (size >= 1 && size <= 4 && i + 4 + size <= limit) {
        timecodeScale = buffer.readUIntBE(i + 4, size);
      }
    }
    if (buffer[i] === 0x44 && buffer[i + 1] === 0x89) {
      const sizeByte = buffer[i + 2]!;
      if (sizeByte === 0x84 && i + 7 <= limit) duration = buffer.readFloatBE(i + 3);
      if (sizeByte === 0x88 && i + 11 <= limit) duration = buffer.readDoubleBE(i + 3);
      if (duration !== null) break;
    }
  }
  if (duration === null) return null;
  return (duration * timecodeScale) / 1e9;
}

async function ffprobeDuration(buffer: Buffer, container: string): Promise<number | null> {
  const dir = await mkdtemp(join(tmpdir(), 'lync-'));
  const file = join(dir, `probe.${container}`);
  try {
    await writeFile(file, buffer);
    const output = await new Promise<string>((resolve, reject) => {
      execFile(
        'ffprobe',
        ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file],
        { timeout: 8000 },
        (error, stdout) => (error ? reject(error) : resolve(stdout)),
      );
    });
    const value = Number.parseFloat(output.trim());
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function extractVideoPoster(buffer: Buffer, container: VideoProbe['container']): Promise<Buffer | null> {
  const dir = await mkdtemp(join(tmpdir(), 'lync-poster-'));
  const input = join(dir, `input.${container}`);
  const output = join(dir, 'poster.jpg');
  try {
    await writeFile(input, buffer);
    await new Promise<void>((resolve, reject) => {
      execFile(
        'ffmpeg',
        ['-v', 'error', '-y', '-ss', '0', '-i', input, '-frames:v', '1', '-f', 'image2', output],
        { timeout: 15000 },
        (error) => (error ? reject(error) : resolve()),
      );
    });
    return await readFile(output);
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function probeVideo(buffer: Buffer): Promise<VideoProbe | null> {
  const container = detectVideoContainer(buffer);
  if (!container) return null;
  const parsed = container === 'mp4' ? mp4Duration(buffer) : webmDuration(buffer);
  if (parsed !== null && parsed > 0) return { container, durationSeconds: parsed };
  const probed = await ffprobeDuration(buffer, container);
  return { container, durationSeconds: probed };
}
