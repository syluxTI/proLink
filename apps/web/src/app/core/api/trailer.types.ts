export type TileSize = 'S' | 'W' | 'T' | 'L';
export type TrailerMood = 'bold' | 'calm' | 'playful' | 'elegant' | 'tech' | 'warm' | 'hype';
export type TrailerMode = 'standard' | 'hype';
export type SceneKind = 'title' | 'statement' | 'list' | 'stat' | 'quote' | 'cta';

export interface TrailerScene {
  kind: SceneKind;
  text: string;
  sub: string | null;
  items: string[] | null;
  value: string | null;
  emoji: string | null;
  durationMs: number;
}

export interface TrailerScript {
  mood: TrailerMood;
  palette: string[];
  headline: string;
  tagline: string;
  scenes: TrailerScene[];
  hashtags: string[];
}

export interface LinkPreview {
  title: string | null;
  description: string | null;
  image: string | null;
  siteName: string | null;
  fetchedAt: string;
}

export interface LinkTrailer {
  status: 'PENDING' | 'READY' | 'FAILED';
  source: 'claude' | 'local';
  model: string | null;
  notes: string | null;
  script: TrailerScript | null;
  error: string | null;
  updatedAt: string;
}

export const TILE_SIZES: { value: TileSize; label: string; cols: number; rows: number }[] = [
  { value: 'S', label: 'Pequena', cols: 1, rows: 1 },
  { value: 'W', label: 'Larga', cols: 2, rows: 1 },
  { value: 'T', label: 'Alta', cols: 1, rows: 2 },
  { value: 'L', label: 'Grande', cols: 2, rows: 2 },
];

export function nextTileSize(current: TileSize): TileSize {
  const order: TileSize[] = ['S', 'W', 'L', 'T'];
  return order[(order.indexOf(current) + 1) % order.length]!;
}

export type BackgroundStyle = 'AURORA' | 'GRADIENT' | 'SOLID' | 'IMAGE';

export interface PageBackground {
  style: BackgroundStyle;
  colors: string[];
  imageUrl: string | null;
  overlay: number;
  angle: number;
}

export const BACKGROUND_STYLES: { value: BackgroundStyle; label: string }[] = [
  { value: 'AURORA', label: 'Aurora' },
  { value: 'GRADIENT', label: 'Gradiente' },
  { value: 'SOLID', label: 'Sólido' },
  { value: 'IMAGE', label: 'Imagem' },
];

export const BACKGROUND_PRESETS: { name: string; colors: string[] }[] = [
  { name: 'Meia-noite', colors: ['#0A84FF', '#5E5CE6', '#000000'] },
  { name: 'Pôr do sol', colors: ['#FF9500', '#FF2D55', '#1C1C1E'] },
  { name: 'Floresta', colors: ['#30D158', '#0A7A4B', '#0B1F17'] },
  { name: 'Lavanda', colors: ['#BF5AF2', '#5E5CE6', '#120B1E'] },
  { name: 'Grafite', colors: ['#3A3A3C', '#1C1C1E', '#000000'] },
  { name: 'Neve', colors: ['#F5F5F7', '#D9D9E0', '#FFFFFF'] },
];

export function defaultBackground(accent: string): PageBackground {
  return { style: 'AURORA', colors: [accent.toUpperCase(), '#5E5CE6', '#000000'], imageUrl: null, overlay: 0.35, angle: 160 };
}
