import { BadGatewayException, HttpException, ServiceUnavailableException } from '@nestjs/common';
import type { MediaKind } from '../generated/prisma/enums.js';

export const MEDIA_GENERATION_PROVIDER = Symbol('MEDIA_GENERATION_PROVIDER');

export const MEDIA_PROVIDER_BLOCKED_MESSAGE =
  'A geração por IA ainda não está liberada: falta configurar MEDIA_PROVIDER_API_KEY (e MEDIA_PROVIDER / MEDIA_PROVIDER_BASE_URL) no ambiente da API.';

export type MediaJobState = 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELED';

export const TERMINAL_MEDIA_STATES: readonly MediaJobState[] = ['SUCCEEDED', 'FAILED', 'CANCELED'];

export interface MediaGenerationRequest {
  jobId: string;
  userId: string;
  prompt: string;
}

export interface MediaGenerationHandle {
  provider: string;
  providerJobId: string;
  state: MediaJobState;
}

export interface MediaGenerationStatus {
  state: MediaJobState;
  fileUrl: string | null;
  error: string | null;
}

export interface MediaGenerationFile {
  data: Buffer;
  contentType: string;
  extension: string;
  bytes: number;
}

export interface MediaGenerationProvider {
  readonly name: string;
  readonly ready: boolean;
  assertReady(): void;
  generateImage(request: MediaGenerationRequest): Promise<MediaGenerationHandle>;
  generateVideo(request: MediaGenerationRequest): Promise<MediaGenerationHandle>;
  status(providerJobId: string): Promise<MediaGenerationStatus>;
  cancel(providerJobId: string): Promise<void>;
  download(fileUrl: string, kind: MediaKind): Promise<MediaGenerationFile>;
}

export class MediaProviderNotConfiguredException extends ServiceUnavailableException {
  constructor(missing: string[] = []) {
    super({ message: MEDIA_PROVIDER_BLOCKED_MESSAGE, missing });
  }
}

export class MediaProviderException extends BadGatewayException {
  readonly provider: string;
  readonly endpoint: string;

  constructor(provider: string, endpoint: string, reason: string) {
    super(`O provedor de mídia ${provider} falhou: ${reason}`);
    this.provider = provider;
    this.endpoint = endpoint;
  }
}

export function isMediaProviderConfigError(error: unknown): error is HttpException {
  return error instanceof MediaProviderNotConfiguredException;
}
