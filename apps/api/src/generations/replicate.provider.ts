import { Inject, Injectable, Logger } from '@nestjs/common';
import type { MediaKind } from '../generated/prisma/enums.js';
import { MEDIA_PROVIDER_CONFIG, mediaProviderReadiness, type MediaProviderConfig } from './media-provider.config.js';
import {
  MediaProviderException,
  MediaProviderNotConfiguredException,
  type MediaGenerationFile,
  type MediaGenerationHandle,
  type MediaGenerationProvider,
  type MediaGenerationRequest,
  type MediaGenerationStatus,
  type MediaJobState,
} from './media-provider.js';

const STATE_BY_REPLICATE_STATUS: Record<string, MediaJobState> = {
  starting: 'PENDING',
  processing: 'RUNNING',
  succeeded: 'SUCCEEDED',
  failed: 'FAILED',
  canceled: 'CANCELED',
};

const EXTENSION_BY_CONTENT_TYPE: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};

const EXPECTED_PREFIX: Record<MediaKind, string> = {
  IMAGE: 'image/',
  VIDEO: 'video/',
};

interface ReplicatePrediction {
  id?: string;
  status?: string;
  output?: unknown;
  error?: unknown;
}

export function replicateState(status: string | undefined): MediaJobState {
  if (!status) return 'PENDING';
  return STATE_BY_REPLICATE_STATUS[status.toLowerCase()] ?? 'PENDING';
}

export function firstFileUrl(output: unknown): string | null {
  if (typeof output === 'string') return output.startsWith('http') ? output : null;
  if (Array.isArray(output)) {
    for (const item of output) {
      const found = firstFileUrl(item);
      if (found) return found;
    }
    return null;
  }
  if (output && typeof output === 'object') {
    const record = output as Record<string, unknown>;
    for (const key of ['url', 'video', 'image', 'file', 'output']) {
      const found = firstFileUrl(record[key]);
      if (found) return found;
    }
  }
  return null;
}

export function describeReplicateError(error: unknown): string | null {
  if (typeof error === 'string' && error.trim()) return error.trim().slice(0, 500);
  if (error && typeof error === 'object') {
    const detail = (error as Record<string, unknown>).detail ?? (error as Record<string, unknown>).message;
    if (typeof detail === 'string' && detail.trim()) return detail.trim().slice(0, 500);
  }
  return null;
}

@Injectable()
export class ReplicateMediaProvider implements MediaGenerationProvider {
  readonly name = 'replicate';
  private readonly logger = new Logger(ReplicateMediaProvider.name);

  constructor(@Inject(MEDIA_PROVIDER_CONFIG) private readonly config: MediaProviderConfig) {}

  get ready(): boolean {
    return mediaProviderReadiness(this.config).ready;
  }

  assertReady(): void {
    const readiness = mediaProviderReadiness(this.config);
    if (!readiness.ready) throw new MediaProviderNotConfiguredException(readiness.missing);
  }

  generateImage(request: MediaGenerationRequest): Promise<MediaGenerationHandle> {
    return this.submit(this.config.imageModel, request);
  }

  generateVideo(request: MediaGenerationRequest): Promise<MediaGenerationHandle> {
    return this.submit(this.config.videoModel, request);
  }

  async status(providerJobId: string): Promise<MediaGenerationStatus> {
    const endpoint = `/v1/predictions/${encodeURIComponent(providerJobId)}`;
    const prediction = await this.call<ReplicatePrediction>('GET', endpoint);
    return this.toStatus(prediction);
  }

  async cancel(providerJobId: string): Promise<void> {
    const endpoint = `/v1/predictions/${encodeURIComponent(providerJobId)}/cancel`;
    try {
      await this.call<ReplicatePrediction>('POST', endpoint);
    } catch (error) {
      this.logger.warn(`Cancel of prediction ${providerJobId} failed: ${(error as Error).message}`);
    }
  }

  async download(fileUrl: string, kind: MediaKind): Promise<MediaGenerationFile> {
    this.assertReady();
    const limit = kind === 'VIDEO' ? this.config.maxVideoBytes : this.config.maxImageBytes;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.requestTimeoutMs * 4);
    try {
      const response = await fetch(fileUrl, { signal: controller.signal, redirect: 'follow' });
      if (!response.ok) {
        throw new MediaProviderException(this.name, fileUrl, `download respondeu ${response.status}`);
      }
      const contentType = (response.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
      if (!contentType.startsWith(EXPECTED_PREFIX[kind])) {
        throw new MediaProviderException(this.name, fileUrl, `tipo de arquivo inesperado "${contentType || 'desconhecido'}" para ${kind}`);
      }
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.byteLength === 0) {
        throw new MediaProviderException(this.name, fileUrl, 'arquivo vazio');
      }
      if (buffer.byteLength > limit) {
        throw new MediaProviderException(this.name, fileUrl, `arquivo com ${buffer.byteLength} bytes acima do limite de ${limit}`);
      }
      return {
        data: buffer,
        contentType,
        extension: EXTENSION_BY_CONTENT_TYPE[contentType] ?? (kind === 'VIDEO' ? 'mp4' : 'png'),
        bytes: buffer.byteLength,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private async submit(model: string, request: MediaGenerationRequest): Promise<MediaGenerationHandle> {
    const endpoint = `/v1/models/${model}/predictions`;
    const prediction = await this.call<ReplicatePrediction>('POST', endpoint, { input: { prompt: request.prompt } });
    if (!prediction.id) {
      throw new MediaProviderException(this.name, endpoint, 'resposta sem id de predição');
    }
    this.logger.log(`Generation ${request.jobId} submitted to ${model} as prediction ${prediction.id}`);
    return { provider: this.name, providerJobId: prediction.id, state: replicateState(prediction.status) };
  }

  private toStatus(prediction: ReplicatePrediction): MediaGenerationStatus {
    const state = replicateState(prediction.status);
    const error = describeReplicateError(prediction.error);
    if (state === 'SUCCEEDED') {
      const fileUrl = firstFileUrl(prediction.output);
      if (!fileUrl) {
        return { state: 'FAILED', fileUrl: null, error: 'o provedor concluiu sem devolver arquivo' };
      }
      return { state, fileUrl, error: null };
    }
    return { state, fileUrl: null, error: state === 'FAILED' ? (error ?? 'o provedor recusou a geração') : error };
  }

  private async call<T>(method: 'GET' | 'POST', endpoint: string, body?: unknown): Promise<T> {
    this.assertReady();
    const url = `${this.config.baseUrl}${endpoint}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.requestTimeoutMs);
    try {
      const init: RequestInit = {
        method,
        signal: controller.signal,
        headers: {
          authorization: `Bearer ${this.config.apiKey}`,
          'content-type': 'application/json',
          accept: 'application/json',
        },
      };
      if (body !== undefined) init.body = JSON.stringify(body);
      const response = await fetch(url, init);
      const text = await response.text();
      const payload = text ? (JSON.parse(text) as unknown) : {};
      if (!response.ok) {
        const detail = describeReplicateError(payload) ?? `status ${response.status}`;
        throw new MediaProviderException(this.name, endpoint, detail);
      }
      return payload as T;
    } catch (error) {
      if (error instanceof MediaProviderException || error instanceof MediaProviderNotConfiguredException) throw error;
      throw new MediaProviderException(this.name, endpoint, (error as Error).message);
    } finally {
      clearTimeout(timer);
    }
  }
}
