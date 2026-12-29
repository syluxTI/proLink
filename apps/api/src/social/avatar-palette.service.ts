import { Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';
import { PreviewService } from '../trailers/preview.service.js';

const HEX = /^#[0-9A-F]{6}$/;
const SAMPLE_SIZE = 32;
const BUCKET_STEP = 32;
const MIN_DISTANCE = 60;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const PALETTE_TIMEOUT_MS = 8000;

interface Bucket {
  key: number;
  count: number;
  r: number;
  g: number;
  b: number;
}

function toHex(r: number, g: number, b: number): string {
  const channel = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(r)}${channel(g)}${channel(b)}`.toUpperCase();
}

function distance(a: Bucket, b: Bucket): number {
  return Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
}

function saturation(bucket: Bucket): number {
  const max = Math.max(bucket.r, bucket.g, bucket.b);
  const min = Math.min(bucket.r, bucket.g, bucket.b);
  if (max === 0) return 0;
  return (max - min) / max;
}

function shift(bucket: Bucket, amount: number): Bucket {
  const luminance = (bucket.r * 299 + bucket.g * 587 + bucket.b * 114) / 1000;
  const direction = luminance > 140 ? -1 : 1;
  return {
    key: -1,
    count: 0,
    r: bucket.r + direction * amount,
    g: bucket.g + direction * amount,
    b: bucket.b + direction * amount,
  };
}

function quantize(data: Buffer, channels: number): Bucket[] {
  const buckets = new Map<number, Bucket>();
  for (let index = 0; index + channels <= data.length; index += channels) {
    const alpha = channels >= 4 ? data[index + 3]! : 255;
    if (alpha < 48) continue;
    const r = data[index]!;
    const g = data[index + 1]!;
    const b = data[index + 2]!;
    const key = (Math.floor(r / BUCKET_STEP) << 10) | (Math.floor(g / BUCKET_STEP) << 5) | Math.floor(b / BUCKET_STEP);
    const existing = buckets.get(key);
    if (existing) {
      existing.count += 1;
      existing.r += r;
      existing.g += g;
      existing.b += b;
      continue;
    }
    buckets.set(key, { key, count: 1, r, g, b });
  }
  return Array.from(buckets.values())
    .map((bucket) => ({
      key: bucket.key,
      count: bucket.count,
      r: bucket.r / bucket.count,
      g: bucket.g / bucket.count,
      b: bucket.b / bucket.count,
    }))
    .sort((a, b) => b.count - a.count);
}

function pickDistinct(buckets: Bucket[]): Bucket[] {
  const vivid = buckets.filter((bucket) => saturation(bucket) >= 0.18);
  const ordered = [...vivid, ...buckets.filter((bucket) => !vivid.includes(bucket))];
  const chosen: Bucket[] = [];
  for (const bucket of ordered) {
    if (chosen.length >= 3) break;
    if (chosen.every((picked) => distance(picked, bucket) >= MIN_DISTANCE)) chosen.push(bucket);
  }
  if (chosen.length === 0 && buckets[0]) chosen.push(buckets[0]);
  if (chosen.length === 1) chosen.push(shift(chosen[0]!, 56));
  if (chosen.length === 2) chosen.push(shift(chosen[0]!, 28));
  return chosen;
}

@Injectable()
export class AvatarPaletteService {
  private readonly logger = new Logger(AvatarPaletteService.name);

  constructor(private readonly previews: PreviewService) {}

  async extract(imageUrl: string | null | undefined): Promise<string[]> {
    if (!imageUrl || !imageUrl.startsWith('http')) return [];
    try {
      const downloaded = await this.previews.fetchBinary(imageUrl, {
        maxBytes: MAX_IMAGE_BYTES,
        timeoutMs: PALETTE_TIMEOUT_MS,
        accept: 'image/*',
      });
      if (!downloaded || downloaded.bytes.byteLength === 0) return [];
      const { data, info } = await sharp(downloaded.bytes, { failOn: 'none' })
        .resize(SAMPLE_SIZE, SAMPLE_SIZE, { fit: 'cover', withoutEnlargement: false })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const buckets = quantize(data, info.channels);
      if (buckets.length === 0) return [];
      const palette = pickDistinct(buckets)
        .map((bucket) => toHex(bucket.r, bucket.g, bucket.b))
        .filter((hex) => HEX.test(hex));
      return Array.from(new Set(palette)).slice(0, 3);
    } catch (error) {
      this.logger.debug(`Palette failed for ${imageUrl}: ${(error as Error).message}`);
      return [];
    }
  }
}
