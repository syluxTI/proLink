export const PMAX_IMAGE_FORMATS = ['MARKETING_IMAGE', 'SQUARE_MARKETING_IMAGE', 'LOGO'] as const;

export type PmaxImageFormat = (typeof PMAX_IMAGE_FORMATS)[number];

export interface PmaxImageSpec {
  ratio: number;
  ratioLabel: string;
  minWidth: number;
  minHeight: number;
  label: string;
}

export const PMAX_IMAGE_SPECS: Record<PmaxImageFormat, PmaxImageSpec> = {
  MARKETING_IMAGE: {
    ratio: 1.91,
    ratioLabel: '1.91:1',
    minWidth: 600,
    minHeight: 314,
    label: 'imagem de marketing',
  },
  SQUARE_MARKETING_IMAGE: {
    ratio: 1,
    ratioLabel: '1:1',
    minWidth: 300,
    minHeight: 300,
    label: 'imagem quadrada',
  },
  LOGO: {
    ratio: 1,
    ratioLabel: '1:1',
    minWidth: 128,
    minHeight: 128,
    label: 'logotipo',
  },
};

export const PMAX_RATIO_TOLERANCE = 0.02;

export type AdsImageOrigin = 'AVATAR' | 'LINK_COVER' | 'GALLERY';

export interface AdsImageCandidate {
  url: string;
  origin: AdsImageOrigin;
  label?: string | null;
}

export interface AdsImagePlanInput {
  avatarUrl?: string | null;
  linkCoverUrls?: (string | null | undefined)[] | null;
  galleryUrls?: (string | null | undefined)[] | null;
}

export interface AdsImageMeasurement {
  url: string;
  origin: AdsImageOrigin;
  width: number;
  height: number;
  ratio: number;
  bytes: number;
  format: string;
}

export interface AdsImageRejection {
  url: string;
  origin: AdsImageOrigin;
  reason: string;
}

export interface AdsImageFormatPlan {
  format: PmaxImageFormat;
  requirement: {
    ratio: string;
    minWidth: number;
    minHeight: number;
    label: string;
  };
  approved: AdsImageMeasurement[];
  rejected: AdsImageRejection[];
}

export interface AdsImagePlan {
  formats: AdsImageFormatPlan[];
  missingFormats: PmaxImageFormat[];
  measured: AdsImageMeasurement[];
  unreadable: AdsImageRejection[];
}
