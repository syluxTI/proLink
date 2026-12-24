import { BadGatewayException } from '@nestjs/common';
import type { MediaKind } from '../generated/prisma/enums.js';
import type { ProfileAnalysis } from './profile-insight.schema.js';

export const MEDIA_GENERATION_PROVIDER = Symbol('MEDIA_GENERATION_PROVIDER');

export type MediaJobState = 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELED';

export const TERMINAL_MEDIA_STATES: readonly MediaJobState[] = ['SUCCEEDED', 'FAILED', 'CANCELED'];

export interface MediaGenerationRequest {
  jobId: string;
  userId: string;
  prompt: string;
  analysis: ProfileAnalysis | null;
}

export interface MediaVideoRequest extends MediaGenerationRequest {
  linkId: string;
  brief: string | null;
}

export interface MediaGenerationHandle {
  provider: string;
  providerJobId: string;
  state: MediaJobState;
}

export interface MediaGenerationStatus {
  state: MediaJobState;
  fileRef: string | null;
  error: string | null;
}

export interface MediaGenerationFile {
  data: Buffer;
  contentType: string;
  extension: string;
  bytes: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
}

export interface MediaGenerationProvider {
  readonly name: string;
  composeImage(request: MediaGenerationRequest): Promise<MediaGenerationFile>;
  startVideo(request: MediaVideoRequest): Promise<MediaGenerationHandle>;
  status(providerJobId: string): Promise<MediaGenerationStatus>;
  cancel(providerJobId: string): Promise<void>;
  download(fileRef: string, kind: MediaKind): Promise<MediaGenerationFile>;
}

export class MediaProviderException extends BadGatewayException {
  readonly provider: string;
  readonly stage: string;

  constructor(provider: string, stage: string, reason: string) {
    super(`A composição de ${provider} falhou em ${stage}: ${reason}`);
    this.provider = provider;
    this.stage = stage;
  }
}
