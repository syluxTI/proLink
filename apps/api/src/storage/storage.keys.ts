import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';

export type MediaKindName = 'IMAGE' | 'VIDEO';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export const ALLOWED_IMAGE_MIME: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/tiff': 'tiff',
};

export const ALLOWED_VIDEO_MIME: Readonly<Record<string, string>> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mp4',
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const MAX_KEY_LENGTH = 512;

export function isAllowedMimeType(mimeType: string): boolean {
  const normalized = mimeType.trim().toLowerCase();
  return normalized in ALLOWED_IMAGE_MIME || normalized in ALLOWED_VIDEO_MIME;
}

export function mediaKindForMime(mimeType: string): MediaKindName | null {
  const normalized = mimeType.trim().toLowerCase();
  if (normalized in ALLOWED_IMAGE_MIME) return 'IMAGE';
  if (normalized in ALLOWED_VIDEO_MIME) return 'VIDEO';
  return null;
}

export function extensionForMime(mimeType: string): string {
  const normalized = mimeType.trim().toLowerCase();
  const extension = ALLOWED_IMAGE_MIME[normalized] ?? ALLOWED_VIDEO_MIME[normalized];
  if (!extension) {
    throw new BadRequestException('Tipo de arquivo não suportado.');
  }
  return extension;
}

export function assertAllowedUpload(mimeType: string, bytes: number): MediaKindName {
  const kind = mediaKindForMime(mimeType);
  if (!kind) {
    throw new BadRequestException('Tipo de arquivo não suportado.');
  }
  if (bytes <= 0) {
    throw new BadRequestException('Arquivo vazio.');
  }
  const limit = kind === 'IMAGE' ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
  if (bytes > limit) {
    throw new PayloadTooLargeException(
      kind === 'IMAGE' ? 'A imagem deve ter no máximo 5 MB.' : 'O vídeo deve ter no máximo 50 MB.',
    );
  }
  return kind;
}

export function assertSafeStorageKey(key: string): string {
  if (!key || key.length > MAX_KEY_LENGTH) {
    throw new BadRequestException('Chave de arquivo inválida.');
  }
  if (key.includes('\\') || key.includes('\0')) {
    throw new BadRequestException('Chave de arquivo inválida.');
  }
  const segments = key.split('/');
  for (const segment of segments) {
    if (!KEY_SEGMENT.test(segment) || segment === '..') {
      throw new BadRequestException('Chave de arquivo inválida.');
    }
  }
  return key;
}

export function buildMediaKey(userId: string, kind: MediaKindName, extension: string): string {
  if (!UUID_PATTERN.test(userId)) {
    throw new BadRequestException('Usuário inválido.');
  }
  const safeExtension = extension.replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (!safeExtension) {
    throw new BadRequestException('Extensão inválida.');
  }
  return assertSafeStorageKey(`users/${userId}/${kind.toLowerCase()}/${randomUUID()}.${safeExtension}`);
}

export function thumbnailKeyFor(key: string): string {
  const base = key.replace(/\.[^./]+$/, '');
  return assertSafeStorageKey(`${base}-thumb.webp`);
}

export function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}
