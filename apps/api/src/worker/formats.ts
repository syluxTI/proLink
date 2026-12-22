import { isRenderFormat, type RenderFormat } from '../renders/render.hash.js';

export type { RenderFormat };

export interface FormatSpec {
  cssWidth: number;
  cssHeight: number;
  outputWidth: number;
  outputHeight: number;
}

export const DEVICE_SCALE_FACTOR = 4;

export const FORMAT_SPECS: Record<RenderFormat, FormatSpec> = {
  '9:16': { cssWidth: 270, cssHeight: 480, outputWidth: 1080, outputHeight: 1920 },
  '1:1': { cssWidth: 270, cssHeight: 270, outputWidth: 1080, outputHeight: 1080 },
  '16:9': { cssWidth: 480, cssHeight: 270, outputWidth: 1920, outputHeight: 1080 },
};

export function resolveFormat(value: string): { format: RenderFormat; spec: FormatSpec } {
  if (!isRenderFormat(value)) {
    throw new Error(`Formato de render desconhecido: ${value}`);
  }
  const spec = FORMAT_SPECS[value];
  if (spec.cssWidth * DEVICE_SCALE_FACTOR !== spec.outputWidth || spec.cssHeight * DEVICE_SCALE_FACTOR !== spec.outputHeight) {
    throw new Error(`Formato ${value} nao fecha com deviceScaleFactor ${DEVICE_SCALE_FACTOR}`);
  }
  return { format: value, spec };
}
