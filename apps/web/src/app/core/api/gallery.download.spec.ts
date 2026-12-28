import { isJsonDownload, parseDownload, readDownloadUrl, readUsages } from './gallery.service';

const ENDPOINT = '/api/gallery/abc/download';

describe('gallery download contract', () => {
  it('recognizes the signed-url answer of the s3 driver', () => {
    expect(isJsonDownload('application/json; charset=utf-8')).toBe(true);
    const payload = parseDownload('{"mode":"url","url":"https://bucket.s3/key?sig=1","fileName":"foto.webp"}');
    expect(readDownloadUrl(payload, ENDPOINT)).toBe('https://bucket.s3/key?sig=1');
  });

  it('does not take a binary stream for json', () => {
    expect(isJsonDownload('image/webp')).toBe(false);
    expect(isJsonDownload('video/mp4')).toBe(false);
    expect(isJsonDownload('')).toBe(false);
  });

  it('falls back to the endpoint when the json carries no url', () => {
    expect(readDownloadUrl(parseDownload('{"mode":"url"}'), ENDPOINT)).toBe(ENDPOINT);
    expect(readDownloadUrl(parseDownload('not json'), ENDPOINT)).toBe(ENDPOINT);
    expect(readDownloadUrl(null, ENDPOINT)).toBe(ENDPOINT);
  });
});

describe('gallery usage contract', () => {
  it('keeps only the known places, in a stable order', () => {
    expect(readUsages(['TRAILER', 'AVATAR', 'SOMETHING_NEW'])).toEqual(['AVATAR', 'TRAILER']);
  });

  it('treats a missing list as not in use', () => {
    expect(readUsages(null)).toEqual([]);
    expect(readUsages(undefined)).toEqual([]);
  });
});
