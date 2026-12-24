import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { open, type FileHandle } from 'node:fs/promises';
import {
  MAX_DESCRIPTION_CHARS,
  MAX_TITLE_CHARS,
  PUBLISH_CONFIG,
  YOUTUBE_CONTENT_TYPE,
  YOUTUBE_DEFAULT_LANGUAGE,
  YOUTUBE_PRIVACY_STATUS,
  YOUTUBE_TOKEN_URL,
  YOUTUBE_UPLOAD_URL,
  youtubeReadiness,
  type PublishConfig,
  type PublishReadiness,
} from './publish.config.js';
import {
  YouTubeNotConfiguredException,
  googleErrorOf,
  googleErrorReason,
  permanent,
  toTransportException,
  toYouTubeException,
} from './publish.errors.js';

const TOKEN_SKEW_MS = 60_000;
const RETRY_BASE_DELAY_MS = 500;
const RESUME_RANGE = /^bytes=0-(\d+)$/;

export interface YouTubeUploadInput {
  filePath: string;
  bytes: number;
  title: string;
  description: string;
  tags?: string[];
}

export interface YouTubeUploadResult {
  videoId: string;
  privacyStatus: string;
  chunks: number;
}

interface VideoResource {
  id?: string;
  status?: {
    privacyStatus?: string;
    uploadStatus?: string;
    rejectionReason?: string;
    failureReason?: string;
  };
  processingDetails?: { processingStatus?: string };
}

interface ResumePoint {
  offset: number;
  videoId?: string;
  privacyStatus?: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((done) => setTimeout(done, ms));
}

function clamp(value: string, max: number): string {
  const text = value.trim().replace(/[<>]/g, '');
  return text.length > max ? text.slice(0, max) : text;
}

@Injectable()
export class YouTubeClient {
  private readonly logger = new Logger(YouTubeClient.name);
  private accessToken: string | null = null;
  private expiresAt = 0;

  constructor(@Inject(PUBLISH_CONFIG) private readonly config: PublishConfig) {}

  get readiness(): PublishReadiness {
    return youtubeReadiness(this.config.youtube);
  }

  get ready(): boolean {
    return this.readiness.ready;
  }

  get channelId(): string | undefined {
    return this.config.youtube.channelId;
  }

  assertReady(): void {
    const readiness = this.readiness;
    if (!readiness.ready) throw new YouTubeNotConfiguredException(readiness.missing);
  }

  async upload(input: YouTubeUploadInput): Promise<YouTubeUploadResult> {
    this.assertReady();
    if (input.bytes <= 0) {
      throw permanent('youtube', HttpStatus.UNPROCESSABLE_ENTITY, `O arquivo ${input.filePath} está vazio.`, 'emptyFile');
    }
    const sessionUrl = await this.openSession(input);
    const handle = await open(input.filePath, 'r');
    try {
      return await this.sendChunks(sessionUrl, handle, input.bytes);
    } finally {
      await handle.close();
    }
  }

  private metadata(input: YouTubeUploadInput): Record<string, unknown> {
    const tags = (input.tags ?? [])
      .map((tag) => tag.replace(/^#/, '').trim())
      .filter((tag) => tag.length > 0)
      .slice(0, 15);
    return {
      snippet: {
        title: clamp(input.title, MAX_TITLE_CHARS) || 'LoopGate',
        description: clamp(input.description, MAX_DESCRIPTION_CHARS),
        categoryId: this.config.youtube.categoryId,
        defaultLanguage: YOUTUBE_DEFAULT_LANGUAGE,
        defaultAudioLanguage: YOUTUBE_DEFAULT_LANGUAGE,
        ...(tags.length > 0 ? { tags } : {}),
      },
      status: {
        privacyStatus: YOUTUBE_PRIVACY_STATUS,
        selfDeclaredMadeForKids: false,
        embeddable: true,
        license: 'youtube',
      },
    };
  }

  private async openSession(input: YouTubeUploadInput): Promise<string> {
    const endpoint = 'POST /upload/youtube/v3/videos';
    const url = `${YOUTUBE_UPLOAD_URL}?uploadType=resumable&part=snippet,status`;
    const response = await this.send(
      url,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${await this.token()}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Length': String(input.bytes),
          'X-Upload-Content-Type': YOUTUBE_CONTENT_TYPE,
        },
        body: JSON.stringify(this.metadata(input)),
      },
      endpoint,
      this.config.youtube.timeoutMs,
    );
    if (!response.ok) throw toYouTubeException(response.status, await this.parse(response), endpoint);
    const location = response.headers.get('location');
    if (!location) {
      throw toYouTubeException(response.status, { error: { message: 'resposta sem header Location' } }, endpoint);
    }
    this.logger.log(`Sessao de upload aberta para ${input.bytes} bytes como ${YOUTUBE_PRIVACY_STATUS}`);
    return location;
  }

  private async sendChunks(sessionUrl: string, handle: FileHandle, total: number): Promise<YouTubeUploadResult> {
    const endpoint = 'PUT upload session';
    const { chunkBytes, maxAttempts, uploadTimeoutMs } = this.config.youtube;
    let offset = 0;
    let attempt = 0;
    let chunks = 0;

    while (offset < total) {
      const length = Math.min(chunkBytes, total - offset);
      const end = offset + length - 1;
      const chunk = await this.readChunk(handle, offset, length);
      const response = await this.send(
        sessionUrl,
        {
          method: 'PUT',
          headers: {
            'Content-Type': YOUTUBE_CONTENT_TYPE,
            'Content-Length': String(chunk.byteLength),
            'Content-Range': `bytes ${offset}-${end}/${total}`,
          },
          body: chunk,
        },
        endpoint,
        uploadTimeoutMs,
      );
      chunks += 1;

      if (response.status === 308) {
        const next = this.resumeOffset(response);
        offset = next ?? end + 1;
        attempt = 0;
        continue;
      }

      if (response.ok) {
        const resource = (await this.parse(response)) as VideoResource;
        if (!resource.id) {
          throw toYouTubeException(response.status, { error: { message: 'upload concluido sem id de video' } }, endpoint);
        }
        this.assertAccepted(resource);
        return { videoId: resource.id, privacyStatus: resource.status?.privacyStatus ?? YOUTUBE_PRIVACY_STATUS, chunks };
      }

      const failure = toYouTubeException(response.status, await this.parse(response), endpoint);
      if (!failure.retryable || attempt >= maxAttempts - 1) throw failure;
      attempt += 1;
      this.logger.warn(
        `Chunk em ${offset}/${total} falhou (${failure.details.reason ?? response.status}), tentativa ${attempt}/${maxAttempts - 1}`,
      );
      await sleep(RETRY_BASE_DELAY_MS * 2 ** (attempt - 1));
      const resumed = await this.queryOffset(sessionUrl, total);
      if (resumed.videoId) {
        return { videoId: resumed.videoId, privacyStatus: resumed.privacyStatus ?? YOUTUBE_PRIVACY_STATUS, chunks };
      }
      offset = resumed.offset;
    }

    throw toYouTubeException(502, { error: { message: 'o YouTube nunca confirmou o fim do upload' } }, endpoint);
  }

  private async queryOffset(sessionUrl: string, total: number): Promise<ResumePoint> {
    const endpoint = 'PUT upload session (status)';
    const response = await this.send(
      sessionUrl,
      { method: 'PUT', headers: { 'Content-Range': `bytes */${total}`, 'Content-Length': '0' } },
      endpoint,
      this.config.youtube.timeoutMs,
    );
    if (response.status === 308) {
      const next = this.resumeOffset(response);
      return { offset: next ?? 0 };
    }
    if (response.ok) {
      const resource = (await this.parse(response)) as VideoResource;
      this.assertAccepted(resource);
      return { offset: total, videoId: resource.id, privacyStatus: resource.status?.privacyStatus };
    }
    throw toYouTubeException(response.status, await this.parse(response), endpoint);
  }

  private assertAccepted(resource: VideoResource): void {
    const uploadStatus = resource.status?.uploadStatus;
    if (uploadStatus === 'rejected') {
      const reason = resource.status?.rejectionReason ?? 'unspecified';
      throw permanent(
        'youtube',
        HttpStatus.UNPROCESSABLE_ENTITY,
        `O YouTube recusou o video ${resource.id ?? '?'} no processamento (uploadStatus rejected, rejectionReason ${reason}).`,
        `rejected:${reason}`,
      );
    }
    if (uploadStatus === 'failed') {
      const reason = resource.status?.failureReason ?? 'unspecified';
      throw permanent(
        'youtube',
        HttpStatus.UNPROCESSABLE_ENTITY,
        `O YouTube nao conseguiu processar o video ${resource.id ?? '?'} (uploadStatus failed, failureReason ${reason}).`,
        `failed:${reason}`,
      );
    }
  }

  private resumeOffset(response: Response): number | null {
    const range = response.headers.get('range');
    if (!range) return 0;
    const match = RESUME_RANGE.exec(range.trim());
    if (!match?.[1]) return null;
    return Number.parseInt(match[1], 10) + 1;
  }

  private async readChunk(handle: FileHandle, offset: number, length: number): Promise<Uint8Array<ArrayBuffer>> {
    const buffer = new Uint8Array(new ArrayBuffer(length));
    const { bytesRead } = await handle.read(buffer, 0, length, offset);
    if (bytesRead < length) {
      throw permanent(
        'youtube',
        HttpStatus.UNPROCESSABLE_ENTITY,
        `O arquivo encolheu durante o upload: esperava ${length} bytes em ${offset} e li ${bytesRead}.`,
        'shortRead',
      );
    }
    return buffer;
  }

  private async send(url: string, init: RequestInit, endpoint: string, timeoutMs: number): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...init, redirect: 'manual', signal: controller.signal });
    } catch (caught) {
      const error = caught as Error;
      if (error.name === 'AbortError' || error.name === 'TimeoutError') {
        throw toTransportException('youtube', endpoint, 'a requisicao estourou o tempo limite');
      }
      throw toTransportException('youtube', endpoint, error.message);
    } finally {
      clearTimeout(timer);
    }
  }

  private async parse(response: Response): Promise<unknown> {
    const text = await response.text().catch(() => '');
    if (!text) return {};
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return { error: { message: `resposta nao-JSON do YouTube: ${text.slice(0, 300)}` } };
    }
  }

  private async token(): Promise<string> {
    const { clientId, clientSecret, refreshToken } = this.config.youtube;
    if (!clientId || !clientSecret || !refreshToken) throw new YouTubeNotConfiguredException(this.readiness.missing);
    if (this.accessToken && Date.now() < this.expiresAt - TOKEN_SKEW_MS) return this.accessToken;

    const endpoint = 'POST oauth2.googleapis.com/token';
    const response = await this.send(
      YOUTUBE_TOKEN_URL,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }),
      },
      endpoint,
      this.config.youtube.timeoutMs,
    );
    const payload = await this.parse(response);
    if (!response.ok) {
      this.accessToken = null;
      const reason = googleErrorReason(googleErrorOf(payload));
      this.logger.error(`Refresh do token do YouTube falhou com ${response.status}${reason ? ` (${reason})` : ''}`);
      throw toYouTubeException(response.status === 400 ? 401 : response.status, payload, endpoint);
    }
    const data = payload as { access_token?: string; expires_in?: number };
    if (!data.access_token) {
      throw toYouTubeException(401, { error: { message: 'resposta de token sem access_token' } }, endpoint);
    }
    this.accessToken = data.access_token;
    this.expiresAt = Date.now() + (data.expires_in ?? 3600) * 1000;
    return this.accessToken;
  }
}
