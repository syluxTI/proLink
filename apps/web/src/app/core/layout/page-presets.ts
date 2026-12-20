import type { PageBackground } from '../api/trailer.types';
import type { IconStyle, TitleStyle } from './page-layout';

export interface PagePreset {
  id: string;
  label: string;
  background: Omit<PageBackground, 'imageUrl'>;
  title: Omit<TitleStyle, 'text'>;
  icons: Omit<IconStyle, 'items'>;
}

export const PAGE_PRESETS: PagePreset[] = [
  {
    id: 'midnight-prism',
    label: 'Midnight Prism',
    background: { style: 'MESH', colors: ['#0A84FF', '#5E5CE6', '#06080F'], overlay: 0.3, angle: 160 },
    title: { preset: 'prism-2', color: '#FFFFFF', accent: '#0A84FF' },
    icons: { background: 'rgba(255,255,255,0.12)', fill: '#FFFFFF', shape: 'SQUIRCLE', outline: true },
  },
  {
    id: 'swiss-paper',
    label: 'Swiss Paper',
    background: { style: 'BAUHAUS', colors: ['#E63946', '#1D3557', '#F1FAEE'], overlay: 0.05, angle: 0 },
    title: { preset: 'pure-5', color: '#111318', accent: '#E63946' },
    icons: { background: '#111318', fill: '#F1FAEE', shape: 'SQUARE', outline: false },
  },
  {
    id: 'neon-grid',
    label: 'Neon Grid',
    background: { style: 'CYBERPUNK', colors: ['#FF2D95', '#00E5FF', '#05020C'], overlay: 0.2, angle: 180 },
    title: { preset: 'neon-5', color: '#FFFFFF', accent: '#FF2D95' },
    icons: { background: 'rgba(0,229,255,0.16)', fill: '#00E5FF', shape: 'SQUIRCLE', outline: true },
  },
  {
    id: 'clay-pastel',
    label: 'Clay Pastel',
    background: { style: 'CLAY', colors: ['#FFB3C1', '#A0C4FF', '#FFF1E6'], overlay: 0, angle: 140 },
    title: { preset: 'pure-7', color: '#3D3047', accent: '#FF8FA3' },
    icons: { background: '#FFFFFF', fill: '#3D3047', shape: 'ROUND', outline: false },
  },
  {
    id: 'kraft-studio',
    label: 'Kraft Studio',
    background: { style: 'KRAFT', colors: ['#C8A165', '#6B4F2A', '#2A1D10'], overlay: 0.1, angle: 120 },
    title: { preset: 'rule-3', color: '#FFF6E6', accent: '#E0A458' },
    icons: { background: 'rgba(255,246,230,0.14)', fill: '#FFF6E6', shape: 'SQUARE', outline: true },
  },
  {
    id: 'aurora-glass',
    label: 'Aurora Glass',
    background: { style: 'AURORA', colors: ['#64D2FF', '#BF5AF2', '#030712'], overlay: 0.35, angle: 160 },
    title: { preset: 'glow-2', color: '#FFFFFF', accent: '#64D2FF' },
    icons: { background: 'rgba(255,255,255,0.1)', fill: '#FFFFFF', shape: 'ROUND', outline: true },
  },
  {
    id: 'halftone-press',
    label: 'Halftone Press',
    background: { style: 'HALFTONE', colors: ['#111111', '#FF3B30', '#F5F5F7'], overlay: 0, angle: 135 },
    title: { preset: 'outline-5', color: '#111111', accent: '#FF3B30' },
    icons: { background: '#111111', fill: '#F5F5F7', shape: 'SQUARE', outline: false },
  },
  {
    id: 'memphis-pop',
    label: 'Memphis Pop',
    background: { style: 'MEMPHIS', colors: ['#FFD60A', '#FF375F', '#1C1C3A'], overlay: 0.1, angle: 45 },
    title: { preset: 'duo-4', color: '#FFD60A', accent: '#FF375F' },
    icons: { background: '#FFD60A', fill: '#1C1C3A', shape: 'ROUND', outline: false },
  },
  {
    id: 'wave-calm',
    label: 'Wave Calm',
    background: { style: 'WAVES', colors: ['#2EC4B6', '#1B6CA8', '#021627'], overlay: 0.2, angle: 180 },
    title: { preset: 'pure-2', color: '#F2FBFF', accent: '#2EC4B6' },
    icons: { background: 'rgba(46,196,182,0.18)', fill: '#F2FBFF', shape: 'SQUIRCLE', outline: true },
  },
  {
    id: 'grain-mono',
    label: 'Grain Mono',
    background: { style: 'GRAIN', colors: ['#2B2B2B', '#555555', '#0E0E0E'], overlay: 0.25, angle: 200 },
    title: { preset: 'mark-6', color: '#FFFFFF', accent: '#9E9E9E' },
    icons: { background: 'rgba(255,255,255,0.08)', fill: '#FFFFFF', shape: 'SQUARE', outline: true },
  },
  {
    id: 'isometric-indigo',
    label: 'Isometric Indigo',
    background: { style: 'ISOMETRIC', colors: ['#5E5CE6', '#32308F', '#0B0A1F'], overlay: 0.2, angle: 160 },
    title: { preset: 'emboss-4', color: '#FFFFFF', accent: '#8E8CFF' },
    icons: { background: 'rgba(142,140,255,0.2)', fill: '#FFFFFF', shape: 'SQUIRCLE', outline: true },
  },
  {
    id: 'bokeh-night',
    label: 'Bokeh Night',
    background: { style: 'BOKEH', colors: ['#FFD60A', '#FF9F0A', '#080606'], overlay: 0.3, angle: 200 },
    title: { preset: 'drop-8', color: '#FFFFFF', accent: '#FFD60A' },
    icons: { background: 'rgba(255,214,10,0.18)', fill: '#FFD60A', shape: 'ROUND', outline: false },
  },
];
