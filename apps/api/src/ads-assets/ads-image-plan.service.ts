import { Inject, Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';
import {
  ADS_IMAGE_SOURCE,
  AdsImageLoadError,
  type AdsImageSource,
} from './ads-image.source.js';
import {
  PMAX_IMAGE_FORMATS,
  PMAX_IMAGE_SPECS,
  PMAX_RATIO_TOLERANCE,
  type AdsImageCandidate,
  type AdsImageFormatPlan,
  type AdsImageMeasurement,
  type AdsImagePlan,
  type AdsImagePlanInput,
  type AdsImageRejection,
  type PmaxImageFormat,
} from './ads-image-plan.types.js';

const MAX_INPUT_PIXELS = 40_000_000;

function ratioOf(width: number, height: number): number {
  return Math.round((width / height) * 1000) / 1000;
}

function ratioLabelOf(ratio: number): string {
  if (Math.abs(ratio - 1) < 0.005) return '1:1';
  return `${ratio.toFixed(2)}:1`;
}

export function candidatesFrom(input: AdsImagePlanInput): AdsImageCandidate[] {
  const candidates: AdsImageCandidate[] = [];
  const push = (url: string | null | undefined, origin: AdsImageCandidate['origin']): void => {
    const trimmed = (url ?? '').trim();
    if (!trimmed) return;
    if (candidates.some((candidate) => candidate.url === trimmed)) return;
    candidates.push({ url: trimmed, origin });
  };
  push(input.avatarUrl, 'AVATAR');
  for (const url of input.linkCoverUrls ?? []) push(url, 'LINK_COVER');
  for (const url of input.galleryUrls ?? []) push(url, 'GALLERY');
  return candidates;
}

@Injectable()
export class AdsImagePlanService {
  private readonly logger = new Logger(AdsImagePlanService.name);

  constructor(@Inject(ADS_IMAGE_SOURCE) private readonly source: AdsImageSource) {}

  async plan(input: AdsImagePlanInput | AdsImageCandidate[]): Promise<AdsImagePlan> {
    const candidates = Array.isArray(input) ? this.dedupe(input) : candidatesFrom(input);
    const measured: AdsImageMeasurement[] = [];
    const unreadable: AdsImageRejection[] = [];

    for (const candidate of candidates) {
      const outcome = await this.measure(candidate);
      if ('reason' in outcome) {
        unreadable.push(outcome);
        continue;
      }
      measured.push(outcome);
    }

    const formats = PMAX_IMAGE_FORMATS.map((format) => this.classify(format, measured));
    const missingFormats = formats.filter((entry) => entry.approved.length === 0).map((entry) => entry.format);
    if (missingFormats.length > 0) {
      this.logger.log(
        `Faltam imagens para ${missingFormats.join(', ')} em ${candidates.length} candidata(s) analisada(s)`,
      );
    }
    return { formats, missingFormats, measured, unreadable };
  }

  async measure(candidate: AdsImageCandidate): Promise<AdsImageMeasurement | AdsImageRejection> {
    let buffer: Buffer;
    try {
      buffer = await this.source.load(candidate.url);
    } catch (error) {
      const reason =
        error instanceof AdsImageLoadError
          ? error.message
          : `não foi possível baixar a imagem (${(error as Error).message})`;
      return { url: candidate.url, origin: candidate.origin, reason };
    }
    try {
      const metadata = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
      const rotated = typeof metadata.orientation === 'number' && metadata.orientation >= 5;
      const width = rotated ? metadata.height : metadata.width;
      const height = rotated ? metadata.width : metadata.height;
      if (!width || !height) {
        return {
          url: candidate.url,
          origin: candidate.origin,
          reason: 'não foi possível ler as dimensões do arquivo',
        };
      }
      return {
        url: candidate.url,
        origin: candidate.origin,
        width,
        height,
        ratio: ratioOf(width, height),
        bytes: buffer.length,
        format: metadata.format ?? 'desconhecido',
      };
    } catch {
      return {
        url: candidate.url,
        origin: candidate.origin,
        reason: 'o arquivo não é uma imagem que conseguimos ler (use PNG, JPG ou WebP)',
      };
    }
  }

  private classify(format: PmaxImageFormat, measured: AdsImageMeasurement[]): AdsImageFormatPlan {
    const spec = PMAX_IMAGE_SPECS[format];
    const approved: AdsImageMeasurement[] = [];
    const rejected: AdsImageRejection[] = [];
    for (const image of measured) {
      const drift = Math.abs(image.ratio - spec.ratio) / spec.ratio;
      if (drift > PMAX_RATIO_TOLERANCE) {
        rejected.push({
          url: image.url,
          origin: image.origin,
          reason: `a imagem tem ${image.width}x${image.height} (proporção ${ratioLabelOf(image.ratio)}) e o formato ${format} exige proporção ${spec.ratioLabel}`,
        });
        continue;
      }
      if (image.width < spec.minWidth || image.height < spec.minHeight) {
        rejected.push({
          url: image.url,
          origin: image.origin,
          reason: `a imagem tem ${image.width}x${image.height}, abaixo do mínimo de ${spec.minWidth}x${spec.minHeight} exigido pelo formato ${format}`,
        });
        continue;
      }
      approved.push(image);
    }
    approved.sort((a, b) => b.width * b.height - a.width * a.height);
    return {
      format,
      requirement: {
        ratio: spec.ratioLabel,
        minWidth: spec.minWidth,
        minHeight: spec.minHeight,
        label: spec.label,
      },
      approved,
      rejected,
    };
  }

  private dedupe(candidates: AdsImageCandidate[]): AdsImageCandidate[] {
    const out: AdsImageCandidate[] = [];
    for (const candidate of candidates) {
      const url = candidate.url.trim();
      if (!url || out.some((item) => item.url === url)) continue;
      out.push({ ...candidate, url });
    }
    return out;
  }
}
