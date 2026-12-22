import { describe, expect, it } from 'vitest';
import {
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  assertAllowedUpload,
  assertSafeStorageKey,
  buildMediaKey,
  extensionForMime,
  isAllowedMimeType,
  mediaKindForMime,
  sha256,
  thumbnailKeyFor,
} from './storage.keys.js';

const USER = '11111111-1111-4111-8111-111111111111';

describe('storage keys', () => {
  it('prefixes every key by user and kind', () => {
    const key = buildMediaKey(USER, 'IMAGE', 'webp');
    expect(key).toMatch(new RegExp(`^users/${USER}/image/[0-9a-f-]{36}\\.webp$`));
  });

  it('refuses a userId that is not a uuid', () => {
    expect(() => buildMediaKey('../../etc', 'IMAGE', 'webp')).toThrow(/Usuário inválido/);
  });

  it('strips anything unsafe from the extension', () => {
    expect(buildMediaKey(USER, 'VIDEO', '../mp4')).toMatch(/\.mp4$/);
  });

  it('rejects traversal and absolute keys', () => {
    for (const bad of ['../secret.webp', 'users/../../etc/passwd', '/etc/passwd', 'a//b.webp', 'a\\b.webp', '']) {
      expect(() => assertSafeStorageKey(bad)).toThrow(/Chave de arquivo inválida/);
    }
  });

  it('accepts canonical and legacy keys', () => {
    expect(assertSafeStorageKey(`users/${USER}/image/abc.webp`)).toBeTruthy();
    expect(assertSafeStorageKey('cover-11111111-1111-4111-8111-111111111111.webp')).toBeTruthy();
  });

  it('derives a thumbnail key next to the original', () => {
    expect(thumbnailKeyFor(`users/${USER}/video/aaa.mp4`)).toBe(`users/${USER}/video/aaa-thumb.webp`);
  });

  it('maps mime types to kinds and extensions', () => {
    expect(mediaKindForMime('image/png')).toBe('IMAGE');
    expect(mediaKindForMime('video/webm')).toBe('VIDEO');
    expect(mediaKindForMime('application/pdf')).toBeNull();
    expect(isAllowedMimeType('image/svg+xml')).toBe(false);
    expect(extensionForMime('video/quicktime')).toBe('mp4');
    expect(() => extensionForMime('application/zip')).toThrow(/não suportado/);
  });

  it('validates the mime allowlist and the size limits', () => {
    expect(assertAllowedUpload('image/png', 1024)).toBe('IMAGE');
    expect(assertAllowedUpload('video/mp4', 1024)).toBe('VIDEO');
    expect(() => assertAllowedUpload('application/x-msdownload', 10)).toThrow(/não suportado/);
    expect(() => assertAllowedUpload('image/png', MAX_IMAGE_BYTES + 1)).toThrow(/5 MB/);
    expect(() => assertAllowedUpload('video/mp4', MAX_VIDEO_BYTES + 1)).toThrow(/50 MB/);
    expect(() => assertAllowedUpload('image/png', 0)).toThrow(/vazio/);
  });

  it('computes a stable sha256', () => {
    expect(sha256(Buffer.from('loopgate'))).toBe(sha256(Buffer.from('loopgate')));
    expect(sha256(Buffer.from('a'))).toHaveLength(64);
  });
});
