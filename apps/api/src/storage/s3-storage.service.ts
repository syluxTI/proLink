import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Readable } from 'node:stream';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { assertSafeStorageKey } from './storage.keys.js';
import { StorageService, type PutObjectOptions, type StorageBody, type StorageObject } from './storage.types.js';

type Signer = (client: S3Client, command: GetObjectCommand, options: { expiresIn: number }) => Promise<string>;

export const S3_MAX_ATTEMPTS = 3;
export const S3_RETRY_BASE_DELAY_MS = 50;

const RETRYABLE_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'InternalError',
  'InternalServerError',
  'RequestTimeout',
  'RequestTimeTooSkewed',
  'ServiceUnavailable',
  'SlowDown',
  'ThrottlingException',
  'TooManyRequests',
  'TimeoutError',
]);

const NOT_FOUND_CODES = new Set(['NoSuchKey', 'NotFound', 'NoSuchBucket', 'ObjectNotInActiveTierError']);

const FORBIDDEN_CODES = new Set([
  'AccessDenied',
  'AllAccessDisabled',
  'InvalidAccessKeyId',
  'SignatureDoesNotMatch',
  'ExpiredToken',
  'InvalidToken',
]);

const QUOTA_CODES = new Set([
  'QuotaExceeded',
  'QuotaExceededException',
  'EntityTooLarge',
  'InsufficientStorage',
  'StorageQuotaExceeded',
  'MaxStorageExceeded',
  'OverQuota',
]);

function statusOf(error: unknown): number | undefined {
  const status = (error as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata?.httpStatusCode;
  return typeof status === 'number' ? status : undefined;
}

function codeOf(error: unknown): string {
  const candidate = error as { name?: string; Code?: string; code?: string; message?: string } | null;
  if (!candidate) return '';
  if (candidate.Code) return candidate.Code;
  if (candidate.code) return candidate.code;
  if (candidate.name && candidate.name !== 'Error') return candidate.name;
  return candidate.message ?? '';
}

function isRetryable(error: unknown): boolean {
  const status = statusOf(error);
  if (status !== undefined && (status >= 500 || status === 429)) return true;
  if (status !== undefined && status >= 400 && status < 500) return false;
  const code = codeOf(error);
  if (RETRYABLE_CODES.has(code)) return true;
  const cause = (error as { cause?: unknown } | null)?.cause;
  if (cause && cause !== error) return isRetryable(cause);
  return false;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
  });
}

@Injectable()
export class S3StorageService extends StorageService {
  readonly driver = 's3' as const;
  private readonly logger = new Logger(S3StorageService.name);
  private readonly bucket: string;
  private readonly ttl: number;

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    @Optional() private readonly client: S3Client = new S3Client({
      region: env.storage.s3.region,
      endpoint: env.storage.s3.endpoint,
      forcePathStyle: env.storage.s3.forcePathStyle,
      maxAttempts: 1,
      requestChecksumCalculation: env.storage.s3.endpoint ? 'WHEN_REQUIRED' : 'WHEN_SUPPORTED',
      responseChecksumValidation: env.storage.s3.endpoint ? 'WHEN_REQUIRED' : 'WHEN_SUPPORTED',
      credentials:
        env.storage.s3.accessKeyId && env.storage.s3.secretAccessKey
          ? { accessKeyId: env.storage.s3.accessKeyId, secretAccessKey: env.storage.s3.secretAccessKey }
          : undefined,
    }),
    @Optional() private readonly signer: Signer = getSignedUrl,
  ) {
    super();
    this.bucket = env.storage.s3.bucket;
    this.ttl = env.storage.signedUrlTtl;
  }

  private translate(operation: string, key: string, error: unknown): HttpException {
    const status = statusOf(error);
    const code = codeOf(error);
    const detail = `${operation} ${this.bucket}/${key} falhou (${code || 'erro desconhecido'}${status ? ` ${status}` : ''})`;
    if (status === 404 || NOT_FOUND_CODES.has(code)) {
      return new NotFoundException('Arquivo não encontrado.');
    }
    if (status === 403 || status === 401 || FORBIDDEN_CODES.has(code)) {
      this.logger.error(detail);
      return new ForbiddenException('O armazenamento recusou a credencial do bucket.');
    }
    if (status === 507 || QUOTA_CODES.has(code)) {
      this.logger.error(detail);
      return new HttpException('O bucket de arquivos está sem espaço.', HttpStatus.INSUFFICIENT_STORAGE);
    }
    this.logger.error(detail);
    return new ServiceUnavailableException('O armazenamento de arquivos está indisponível.');
  }

  private async run<T>(operation: string, key: string, call: () => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= S3_MAX_ATTEMPTS; attempt += 1) {
      try {
        return await call();
      } catch (error) {
        lastError = error;
        if (attempt >= S3_MAX_ATTEMPTS || !isRetryable(error)) break;
        this.logger.warn(
          `${operation} ${this.bucket}/${key} falhou na tentativa ${attempt}/${S3_MAX_ATTEMPTS} (${codeOf(error)}), tentando de novo`,
        );
        await delay(S3_RETRY_BASE_DELAY_MS * 2 ** (attempt - 1));
      }
    }
    throw this.translate(operation, key, lastError);
  }

  async put(key: string, body: StorageBody, options: PutObjectOptions): Promise<void> {
    assertSafeStorageKey(key);
    const contentLength = Buffer.isBuffer(body) ? body.length : options.contentLength;
    await this.run('put', key, () =>
      this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: body,
          ContentType: options.contentType,
          CacheControl: options.cacheControl ?? 'public, max-age=31536000, immutable',
          ContentLength: contentLength,
          Metadata: options.checksum ? { sha256: options.checksum } : undefined,
        }),
      ),
    );
  }

  async get(key: string): Promise<StorageObject> {
    assertSafeStorageKey(key);
    const result = await this.run('get', key, () =>
      this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key })),
    );
    if (!result.Body) {
      throw new NotFoundException('Arquivo não encontrado.');
    }
    return {
      body: result.Body as Readable,
      contentType: result.ContentType ?? null,
      bytes: typeof result.ContentLength === 'number' ? result.ContentLength : null,
    };
  }

  async delete(key: string): Promise<void> {
    assertSafeStorageKey(key);
    await this.run('delete', key, () =>
      this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key })),
    );
  }

  async signedUrl(key: string, ttlSeconds?: number, downloadName?: string): Promise<string> {
    assertSafeStorageKey(key);
    const expiresIn = Math.max(30, Math.min(ttlSeconds ?? this.ttl, 3600));
    const safeName = downloadName?.replace(/[^A-Za-z0-9._-]+/g, '-');
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ...(safeName ? { ResponseContentDisposition: `attachment; filename="${safeName}"` } : {}),
    });
    return this.signer(this.client, command, { expiresIn });
  }

  async exists(key: string): Promise<boolean> {
    assertSafeStorageKey(key);
    try {
      await this.run('head', key, () => this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key })));
      return true;
    } catch {
      return false;
    }
  }

  publicUrl(key: string): string {
    assertSafeStorageKey(key);
    const publicBaseUrl = this.env.storage.s3.publicBaseUrl;
    if (publicBaseUrl) return `${publicBaseUrl}/${key}`;
    return `${this.env.publicUrl}/${this.env.apiPrefix}/uploads/${key}`;
  }

  objectUrl(key: string): string {
    assertSafeStorageKey(key);
    const { publicBaseUrl, endpoint, forcePathStyle, region } = this.env.storage.s3;
    if (publicBaseUrl) return `${publicBaseUrl}/${key}`;
    if (endpoint) {
      const base = endpoint.replace(/\/+$/, '');
      return forcePathStyle ? `${base}/${this.bucket}/${key}` : base.replace('://', `://${this.bucket}.`) + `/${key}`;
    }
    return `https://${this.bucket}.s3.${region}.amazonaws.com/${key}`;
  }
}
