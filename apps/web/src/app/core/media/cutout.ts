export interface CutoutOptions {
  tolerance?: number;
  feather?: boolean;
  maxSide?: number;
}

export interface CutoutResult {
  blob: Blob;
  removed: number;
}

const MAX_SIDE = 1600;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : Math.round((sorted[middle - 1]! + sorted[middle]!) / 2);
}

function sampleEdges(data: Uint8ClampedArray, width: number, height: number): { base: [number, number, number]; spread: number } {
  const r: number[] = [];
  const g: number[] = [];
  const b: number[] = [];
  const step = Math.max(1, Math.round(Math.min(width, height) / 160));
  const push = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    r.push(data[i]!);
    g.push(data[i + 1]!);
    b.push(data[i + 2]!);
  };
  for (let x = 0; x < width; x += step) {
    push(x, 0);
    push(x, height - 1);
  }
  for (let y = 0; y < height; y += step) {
    push(0, y);
    push(width - 1, y);
  }
  const base: [number, number, number] = [median(r), median(g), median(b)];
  let total = 0;
  for (let i = 0; i < r.length; i += 1) {
    total += Math.abs(r[i]! - base[0]) + Math.abs(g[i]! - base[1]) + Math.abs(b[i]! - base[2]);
  }
  return { base, spread: total / Math.max(1, r.length * 3) };
}

function paint(width: number, height: number): { canvas: HTMLCanvasElement | OffscreenCanvas; context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D } {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (context) return { canvas, context };
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('canvas unavailable');
  return { canvas, context };
}

function toBlob(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<Blob> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type: 'image/png' });
  return new Promise((resolve, reject) => {
    (canvas as HTMLCanvasElement).toBlob((blob) => (blob ? resolve(blob) : reject(new Error('encode failed'))), 'image/png');
  });
}

export async function cutoutBackground(file: Blob, options: CutoutOptions = {}): Promise<CutoutResult> {
  const bitmap = await createImageBitmap(file);
  const limit = options.maxSide ?? MAX_SIDE;
  const scale = Math.min(1, limit / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const { canvas, context } = paint(width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();

  const image = context.getImageData(0, 0, width, height);
  const data = image.data;
  const { base, spread } = sampleEdges(data, width, height);
  const tolerance = options.tolerance ?? Math.min(110, Math.max(26, spread * 2.6 + 18));
  const limitSquared = tolerance * tolerance * 3;

  const pixels = width * height;
  const state = new Uint8Array(pixels);
  const queue = new Int32Array(pixels);
  let head = 0;
  let tail = 0;

  const matches = (index: number): boolean => {
    const i = index * 4;
    const dr = data[i]! - base[0];
    const dg = data[i + 1]! - base[1];
    const db = data[i + 2]! - base[2];
    return dr * dr + dg * dg + db * db <= limitSquared;
  };

  const seed = (index: number) => {
    if (state[index] || !matches(index)) return;
    state[index] = 1;
    queue[tail++] = index;
  };

  for (let x = 0; x < width; x += 1) {
    seed(x);
    seed((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += 1) {
    seed(y * width);
    seed(y * width + width - 1);
  }

  while (head < tail) {
    const index = queue[head++]!;
    const x = index % width;
    const y = (index / width) | 0;
    if (x > 0) seed(index - 1);
    if (x < width - 1) seed(index + 1);
    if (y > 0) seed(index - width);
    if (y < height - 1) seed(index + width);
  }

  let removed = 0;
  for (let index = 0; index < pixels; index += 1) {
    if (!state[index]) continue;
    data[index * 4 + 3] = 0;
    removed += 1;
  }

  if (options.feather !== false) {
    const alpha = new Uint8ClampedArray(pixels);
    for (let index = 0; index < pixels; index += 1) alpha[index] = data[index * 4 + 3]!;
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const index = y * width + x;
        const center = alpha[index]!;
        const around =
          alpha[index - 1]! + alpha[index + 1]! + alpha[index - width]! + alpha[index + width]!;
        if (center === 255 && around === 1020) continue;
        if (center === 0 && around === 0) continue;
        data[index * 4 + 3] = Math.round((center * 2 + around) / 6);
      }
    }
    for (let index = 0; index < pixels; index += 1) {
      const a = data[index * 4 + 3]! / 255;
      if (a <= 0 || a >= 1) continue;
      const i = index * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        const value = (data[i + channel]! - base[channel]! * (1 - a)) / a;
        data[i + channel] = Math.max(0, Math.min(255, Math.round(value)));
      }
    }
  }

  context.putImageData(image, 0, 0);
  return { blob: await toBlob(canvas), removed: removed / pixels };
}
