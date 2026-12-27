import { describe, expect, it } from 'vitest';
import { IMAGE_URL_PATTERN, MEDIA_URL_PATTERN } from './media-url.js';

const USER = '3607caef-01f6-4855-8a8a-41720e1c2f62';
const ASSET = 'b2924005-4072-4807-b269-0ac195e18fe4';

describe('MEDIA_URL_PATTERN', () => {
  it('aceita o caminho de upload atual', () => {
    expect(MEDIA_URL_PATTERN.test(`/api/uploads/users/${USER}/image/${ASSET}.webp`)).toBe(true);
    expect(MEDIA_URL_PATTERN.test(`/api/uploads/users/${USER}/video/${ASSET}.mp4`)).toBe(true);
    expect(MEDIA_URL_PATTERN.test(`/api/uploads/users/${USER}/video/${ASSET}.webm`)).toBe(true);
    expect(MEDIA_URL_PATTERN.test(`/api/uploads/users/${USER}/image/${ASSET}-thumb.webp`)).toBe(true);
  });

  it('aceita o caminho legado e https', () => {
    expect(MEDIA_URL_PATTERN.test(`/api/uploads/cover-${ASSET}.webp`)).toBe(true);
    expect(MEDIA_URL_PATTERN.test(`/api/uploads/avatar-${ASSET}.webp`)).toBe(true);
    expect(MEDIA_URL_PATTERN.test('https://cdn.exemplo.com/a/b.webp')).toBe(true);
  });

  it('recusa caminho fora do bucket do usuario', () => {
    expect(MEDIA_URL_PATTERN.test('/api/uploads/../../etc/passwd')).toBe(false);
    expect(MEDIA_URL_PATTERN.test(`/api/uploads/users/${USER}/image/${ASSET}.exe`)).toBe(false);
    expect(MEDIA_URL_PATTERN.test(`/api/uploads/users/nao-e-uuid/image/${ASSET}.webp`)).toBe(false);
    expect(MEDIA_URL_PATTERN.test(`http://loopgate.sylux.com.br/api/uploads/users/${USER}/image/${ASSET}.webp`)).toBe(false);
    expect(MEDIA_URL_PATTERN.test('javascript:alert(1)')).toBe(false);
  });
});

describe('IMAGE_URL_PATTERN', () => {
  it('aceita somente imagem', () => {
    expect(IMAGE_URL_PATTERN.test(`/api/uploads/users/${USER}/image/${ASSET}.webp`)).toBe(true);
    expect(IMAGE_URL_PATTERN.test(`/api/uploads/users/${USER}/video/${ASSET}.mp4`)).toBe(false);
    expect(IMAGE_URL_PATTERN.test(`/api/uploads/users/${USER}/image/${ASSET}.mp4`)).toBe(false);
  });
});
