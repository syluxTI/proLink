export type TitleFx = 'pure' | 'prism' | 'outline' | 'neon' | 'drop' | 'emboss' | 'duo' | 'glow' | 'rule' | 'mark';

export interface TitlePreset {
  id: string;
  label: string;
  fx: TitleFx;
  family: 'sans' | 'mark';
  weight: number;
  size: number;
  tracking: string;
  leading: number;
  transform: 'none' | 'uppercase' | 'lowercase' | 'capitalize';
  italic: boolean;
}

interface Skin {
  fx: TitleFx;
  name: string;
  family: 'sans' | 'mark';
}

interface Shape {
  weight: number;
  size: number;
  tracking: string;
  leading: number;
  transform: 'none' | 'uppercase' | 'lowercase' | 'capitalize';
  italic: boolean;
}

const SKINS: Skin[] = [
  { fx: 'pure', name: 'Pure', family: 'sans' },
  { fx: 'prism', name: 'Prism', family: 'sans' },
  { fx: 'outline', name: 'Outline', family: 'sans' },
  { fx: 'neon', name: 'Neon', family: 'mark' },
  { fx: 'drop', name: 'Drop', family: 'sans' },
  { fx: 'emboss', name: 'Emboss', family: 'sans' },
  { fx: 'duo', name: 'Duo', family: 'sans' },
  { fx: 'glow', name: 'Glow', family: 'sans' },
  { fx: 'rule', name: 'Rule', family: 'mark' },
  { fx: 'mark', name: 'Mark', family: 'mark' },
];

const SHAPES: Shape[] = [
  { weight: 200, size: 1, tracking: '-0.04em', leading: 1, transform: 'none', italic: false },
  { weight: 300, size: 1.1, tracking: '-0.045em', leading: 0.98, transform: 'none', italic: false },
  { weight: 500, size: 0.92, tracking: '0.02em', leading: 1.05, transform: 'uppercase', italic: false },
  { weight: 700, size: 1.16, tracking: '-0.05em', leading: 0.95, transform: 'none', italic: false },
  { weight: 800, size: 1.26, tracking: '-0.06em', leading: 0.9, transform: 'uppercase', italic: false },
  { weight: 400, size: 0.86, tracking: '0.24em', leading: 1.3, transform: 'uppercase', italic: false },
  { weight: 600, size: 1.02, tracking: '0.01em', leading: 1.02, transform: 'capitalize', italic: false },
  { weight: 200, size: 1.32, tracking: '-0.055em', leading: 0.88, transform: 'lowercase', italic: false },
  { weight: 500, size: 1.04, tracking: '0.14em', leading: 1.12, transform: 'uppercase', italic: false },
  { weight: 300, size: 0.96, tracking: '-0.01em', leading: 1.06, transform: 'none', italic: true },
];

function build(): TitlePreset[] {
  const presets: TitlePreset[] = [];
  for (const skin of SKINS) {
    SHAPES.forEach((shape, index) => {
      presets.push({
        id: `${skin.fx}-${index + 1}`,
        label: `${skin.name} ${String(index + 1).padStart(2, '0')}`,
        fx: skin.fx,
        family: skin.family,
        ...shape,
      });
    });
  }
  return presets;
}

export const TITLE_PRESETS: TitlePreset[] = build();

export const DEFAULT_TITLE_PRESET = TITLE_PRESETS[0]!.id;

export function findTitlePreset(id: string): TitlePreset {
  return TITLE_PRESETS.find((preset) => preset.id === id) ?? TITLE_PRESETS[0]!;
}

export function titleVars(preset: TitlePreset, color: string, accent: string): Record<string, string> {
  return {
    '--t-family': preset.family === 'mark' ? "var(--font-mark)" : 'var(--font)',
    '--t-weight': String(preset.weight),
    '--t-scale': String(preset.size),
    '--t-track': preset.tracking,
    '--t-lead': String(preset.leading),
    '--t-transform': preset.transform,
    '--t-style': preset.italic ? 'italic' : 'normal',
    '--t-color': color,
    '--t-accent': accent,
  };
}

export function titleClass(preset: TitlePreset): string {
  return `lg-title fx-${preset.fx}`;
}
