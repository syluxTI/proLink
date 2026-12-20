import { cutoutBackground } from './cutout';

const OPENCV_URL = 'https://docs.opencv.org/4.10.0/opencv.js';
const CASCADE_URL = 'https://raw.githubusercontent.com/opencv/opencv/4.x/data/haarcascades/haarcascade_frontalface_default.xml';
const CASCADE_FILE = 'haarcascade_frontalface_default.xml';
const MAX_SIDE = 1400;
const LOAD_TIMEOUT_MS = 12_000;

interface CvMat {
  delete(): void;
  rows: number;
  cols: number;
  data: Uint8Array;
  ucharPtr(row: number, col: number): Uint8Array;
}

interface CvRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface CvRectVector {
  size(): number;
  get(index: number): CvRect;
  delete(): void;
}

interface CvClassifier {
  load(path: string): boolean;
  detectMultiScale(image: CvMat, objects: CvRectVector, scaleFactor: number, minNeighbors: number): void;
  delete(): void;
}

interface CvModule {
  onRuntimeInitialized?: () => void;
  Mat: new (rows?: number, cols?: number, type?: number, fill?: unknown) => CvMat;
  RectVector: new () => CvRectVector;
  CascadeClassifier: new () => CvClassifier;
  Size: new (width: number, height: number) => unknown;
  Point: new (x: number, y: number) => unknown;
  Scalar: new (a: number, b?: number, c?: number, d?: number) => unknown;
  imread(source: HTMLCanvasElement | HTMLImageElement): CvMat;
  cvtColor(src: CvMat, dst: CvMat, code: number): void;
  grabCut(src: CvMat, mask: CvMat, rect: CvRect, bgdModel: CvMat, fgdModel: CvMat, iterations: number, mode: number): void;
  GaussianBlur(src: CvMat, dst: CvMat, size: unknown, sigmaX: number): void;
  ellipse(image: CvMat, center: unknown, axes: unknown, angle: number, start: number, end: number, color: unknown, thickness: number): void;
  rectangle(image: CvMat, start: unknown, end: unknown, color: unknown, thickness: number): void;
  equalizeHist(src: CvMat, dst: CvMat): void;
  FS_createDataFile(parent: string, name: string, data: Uint8Array, canRead: boolean, canWrite: boolean, canOwn?: boolean): void;
  COLOR_RGBA2RGB: number;
  COLOR_RGBA2GRAY: number;
  CV_8UC1: number;
  CV_64FC1: number;
  GC_BGD: number;
  GC_FGD: number;
  GC_PR_BGD: number;
  GC_PR_FGD: number;
  GC_INIT_WITH_MASK: number;
}

type CvWindow = Window & { cv?: CvModule | Promise<CvModule> };

let pending: Promise<CvModule | null> | null = null;
let cascadeReady: boolean | null = null;

function loadOpenCv(): Promise<CvModule | null> {
  if (pending) return pending;
  pending = new Promise<CvModule | null>((resolve) => {
    const view = window as CvWindow;
    const ready = (cv: CvModule) => resolve(cv);

    const existing = view.cv;
    if (existing && typeof (existing as CvModule).imread === 'function') {
      ready(existing as CvModule);
      return;
    }

    const script = document.createElement('script');
    script.src = OPENCV_URL;
    script.async = true;
    const timer = setTimeout(() => resolve(null), LOAD_TIMEOUT_MS);

    script.addEventListener('load', () => {
      const loaded = (window as CvWindow).cv;
      if (!loaded) {
        clearTimeout(timer);
        resolve(null);
        return;
      }
      if (typeof (loaded as CvModule).imread === 'function') {
        clearTimeout(timer);
        ready(loaded as CvModule);
        return;
      }
      if (typeof (loaded as Promise<CvModule>).then === 'function') {
        (loaded as Promise<CvModule>)
          .then((cv) => {
            clearTimeout(timer);
            ready(cv);
          })
          .catch(() => {
            clearTimeout(timer);
            resolve(null);
          });
        return;
      }
      (loaded as CvModule).onRuntimeInitialized = () => {
        clearTimeout(timer);
        ready((window as CvWindow).cv as CvModule);
      };
    });

    script.addEventListener('error', () => {
      clearTimeout(timer);
      resolve(null);
    });

    document.head.appendChild(script);
  });
  return pending;
}

async function ensureCascade(cv: CvModule): Promise<boolean> {
  if (cascadeReady !== null) return cascadeReady;
  try {
    const response = await fetch(CASCADE_URL, { mode: 'cors' });
    if (!response.ok) throw new Error('cascade fetch failed');
    const buffer = new Uint8Array(await response.arrayBuffer());
    cv.FS_createDataFile('/', CASCADE_FILE, buffer, true, false, false);
    cascadeReady = true;
  } catch {
    cascadeReady = false;
  }
  return cascadeReady;
}

function faceIn(cv: CvModule, source: CvMat): CvRect | null {
  const gray = new cv.Mat();
  const faces = new cv.RectVector();
  const classifier = new cv.CascadeClassifier();
  try {
    if (!classifier.load(CASCADE_FILE)) return null;
    cv.cvtColor(source, gray, cv.COLOR_RGBA2GRAY);
    cv.equalizeHist(gray, gray);
    classifier.detectMultiScale(gray, faces, 1.15, 4);
    if (faces.size() === 0) return null;
    let best = faces.get(0);
    for (let i = 1; i < faces.size(); i += 1) {
      const candidate = faces.get(i);
      if (candidate.width * candidate.height > best.width * best.height) best = candidate;
    }
    return { x: best.x, y: best.y, width: best.width, height: best.height };
  } catch {
    return null;
  } finally {
    gray.delete();
    faces.delete();
    classifier.delete();
  }
}

async function draw(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('canvas unavailable');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas;
}

export interface SmartCutoutResult {
  blob: Blob;
  removed: number;
  engine: 'grabcut' | 'flood';
}

async function runGrabCut(cv: CvModule, file: Blob): Promise<SmartCutoutResult | null> {
  const canvas = await draw(file);
  const width = canvas.width;
  const height = canvas.height;
  const rgba = cv.imread(canvas);
  const src = new cv.Mat();
  const mask = new cv.Mat(height, width, cv.CV_8UC1, new cv.Scalar(cv.GC_PR_BGD));
  const bgdModel = new cv.Mat(1, 65, cv.CV_64FC1, new cv.Scalar(0));
  const fgdModel = new cv.Mat(1, 65, cv.CV_64FC1, new cv.Scalar(0));

  try {
    cv.cvtColor(rgba, src, cv.COLOR_RGBA2RGB);

    const marginX = Math.round(width * 0.04);
    const marginY = Math.round(height * 0.03);
    const rect: CvRect = {
      x: marginX,
      y: marginY,
      width: Math.max(1, width - marginX * 2),
      height: Math.max(1, height - marginY * 2),
    };

    cv.rectangle(mask, new cv.Point(rect.x, rect.y), new cv.Point(rect.x + rect.width, rect.y + rect.height), new cv.Scalar(cv.GC_PR_FGD), -1);
    cv.rectangle(mask, new cv.Point(0, 0), new cv.Point(width - 1, Math.max(1, marginY)), new cv.Scalar(cv.GC_BGD), -1);
    cv.rectangle(mask, new cv.Point(0, 0), new cv.Point(Math.max(1, marginX), height - 1), new cv.Scalar(cv.GC_BGD), -1);
    cv.rectangle(mask, new cv.Point(width - Math.max(1, marginX), 0), new cv.Point(width - 1, height - 1), new cv.Scalar(cv.GC_BGD), -1);

    await ensureCascade(cv);
    const face = cascadeReady ? faceIn(cv, rgba) : null;
    if (face) {
      const cx = face.x + face.width / 2;
      const cy = face.y + face.height / 2;
      cv.ellipse(
        mask,
        new cv.Point(Math.round(cx), Math.round(cy)),
        new cv.Size(Math.round(face.width * 0.42), Math.round(face.height * 0.52)),
        0,
        0,
        360,
        new cv.Scalar(cv.GC_FGD),
        -1,
      );
      const torsoTop = Math.round(cy + face.height * 0.75);
      const torsoHalf = Math.round(face.width * 0.95);
      if (torsoTop < height - 2) {
        cv.rectangle(
          mask,
          new cv.Point(Math.max(0, Math.round(cx) - torsoHalf), torsoTop),
          new cv.Point(Math.min(width - 1, Math.round(cx) + torsoHalf), height - 1),
          new cv.Scalar(cv.GC_PR_FGD),
          -1,
        );
      }
    }

    cv.grabCut(src, mask, rect, bgdModel, fgdModel, 5, cv.GC_INIT_WITH_MASK);

    const alpha = new cv.Mat(height, width, cv.CV_8UC1, new cv.Scalar(0));
    let kept = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const value = mask.ucharPtr(y, x)[0]!;
        const inside = value === cv.GC_FGD || value === cv.GC_PR_FGD;
        if (inside) {
          alpha.ucharPtr(y, x)[0] = 255;
          kept += 1;
        }
      }
    }
    cv.GaussianBlur(alpha, alpha, new cv.Size(5, 5), 0);

    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    const image = context.getImageData(0, 0, width, height);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        image.data[(y * width + x) * 4 + 3] = alpha.ucharPtr(y, x)[0]!;
      }
    }
    context.putImageData(image, 0, 0);
    alpha.delete();

    const removed = 1 - kept / (width * height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    return blob ? { blob, removed, engine: 'grabcut' } : null;
  } catch {
    return null;
  } finally {
    rgba.delete();
    src.delete();
    mask.delete();
    bgdModel.delete();
    fgdModel.delete();
  }
}

export async function smartCutout(file: Blob): Promise<SmartCutoutResult> {
  const cv = await loadOpenCv();
  if (cv) {
    const result = await runGrabCut(cv, file);
    if (result && result.removed > 0.02 && result.removed < 0.96) return result;
  }
  const fallback = await cutoutBackground(file);
  return { ...fallback, engine: 'flood' };
}
