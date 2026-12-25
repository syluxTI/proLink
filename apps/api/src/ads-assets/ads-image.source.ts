import { Injectable } from '@nestjs/common';

export const ADS_IMAGE_SOURCE = Symbol('ADS_IMAGE_SOURCE');

export const ADS_IMAGE_MAX_BYTES = 12 * 1024 * 1024;
export const ADS_IMAGE_TIMEOUT_MS = 15_000;

export class AdsImageLoadError extends Error {}

export interface AdsImageSource {
  load(url: string): Promise<Buffer>;
}

function megabytes(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1).replace('.', ',');
}

@Injectable()
export class HttpAdsImageSource implements AdsImageSource {
  async load(url: string): Promise<Buffer> {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new AdsImageLoadError('o endereço da imagem não é uma URL válida');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new AdsImageLoadError('o endereço da imagem precisa começar com http ou https');
    }
    let response: Response;
    try {
      response = await fetch(parsed, { redirect: 'follow', signal: AbortSignal.timeout(ADS_IMAGE_TIMEOUT_MS) });
    } catch (error) {
      throw new AdsImageLoadError(`não foi possível baixar a imagem (${(error as Error).message})`);
    }
    if (!response.ok) {
      throw new AdsImageLoadError(`o servidor da imagem respondeu HTTP ${response.status}`);
    }
    const declared = Number.parseInt(response.headers.get('content-length') ?? '', 10);
    if (Number.isFinite(declared) && declared > ADS_IMAGE_MAX_BYTES) {
      throw new AdsImageLoadError(
        `a imagem tem ${megabytes(declared)} MB, acima do limite de ${megabytes(ADS_IMAGE_MAX_BYTES)} MB`,
      );
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0) {
      throw new AdsImageLoadError('o arquivo baixado está vazio');
    }
    if (buffer.length > ADS_IMAGE_MAX_BYTES) {
      throw new AdsImageLoadError(
        `a imagem tem ${megabytes(buffer.length)} MB, acima do limite de ${megabytes(ADS_IMAGE_MAX_BYTES)} MB`,
      );
    }
    return buffer;
  }
}
