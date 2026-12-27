const HTTPS_URL = 'https:\\/\\/[^\\s]{4,2040}';
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const LEGACY_PREFIX = '(?:avatar|background|cover)';

function uploadPath(kinds: string, extensions: string): string {
  return `\\/api\\/uploads\\/(?:users\\/${UUID}\\/${kinds}\\/${UUID}(?:-thumb)?|${LEGACY_PREFIX}-${UUID})\\.(?:${extensions})`;
}

export const MEDIA_URL_PATTERN = new RegExp(`^(?:${HTTPS_URL}|${uploadPath('(?:image|video)', 'webp|mp4|webm')})$`, 'i');

export const IMAGE_URL_PATTERN = new RegExp(`^(?:${HTTPS_URL}|${uploadPath('image', 'webp')})$`, 'i');

export const MEDIA_URL_MESSAGE = 'media must be an https URL or an uploaded file';

export const IMAGE_URL_MESSAGE = 'image must be an https URL or an uploaded file';
