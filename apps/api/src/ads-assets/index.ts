export { AdsAssetsModule } from './ads-assets.module.js';
export { AdsCopyService, ADS_COPY_SYSTEM_PROMPT } from './ads-copy.service.js';
export { AdsImagePlanService, candidatesFrom } from './ads-image-plan.service.js';
export {
  ADS_COPY_COUNTS,
  ADS_COPY_LIMITS,
  FORBIDDEN_COPY_TERMS,
  countChars,
  findForbiddenTerm,
  truncateAtWord,
} from './ads-copy.rules.js';
export {
  ADS_IMAGE_SOURCE,
  AdsImageLoadError,
  HttpAdsImageSource,
  type AdsImageSource,
} from './ads-image.source.js';
export type {
  AdsCopyAssets,
  AdsCopyContext,
  AdsCopyResult,
  AdsCopySocialLink,
  AdsCopySource,
} from './ads-copy.types.js';
export {
  PMAX_IMAGE_FORMATS,
  PMAX_IMAGE_SPECS,
  PMAX_RATIO_TOLERANCE,
  type AdsImageCandidate,
  type AdsImageFormatPlan,
  type AdsImageMeasurement,
  type AdsImageOrigin,
  type AdsImagePlan,
  type AdsImagePlanInput,
  type AdsImageRejection,
  type PmaxImageFormat,
} from './ads-image-plan.types.js';
