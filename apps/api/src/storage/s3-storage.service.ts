import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import type { Readable } from 'node:stream';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { assertSafeStorageKey } from './storage.keys.js';
import { StorageService, type PutObjectOptions, type StorageBody, type StorageObject } from './storage.types.js';

type Signer = (client: S3Client, command: GetObjectCommand, options: { expiresIn: number }) => Promise<string>;

@Injectable()
export class S3StorageService extends StorageService {
  readonly driver = 's3' as const;
  private readonly bucket: string;
  private readonly ttl: number;

  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    @Optional() private readonly client: S3Client = new S3Client({
      region: env.storage.s3.region,
      endpoint: env.storage.s3.endpoint,
      forcePathStyle: env.storage.s3.forcePathStyle,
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

  async put(key: string, body: StorageBody, options: PutObjectOptions): Promise<void> {
    assertSafeStorageKey(key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: options.contentType,
        CacheControl: options.cacheControl ?? 'public, max-age=31536000, immutable',
        ContentLength: Buffer.isBuffer(body) ? body.length : undefined,
        Metadata: options.checksum ? { sha256: options.checksum } : undefined,
      }),
    );
  }

  async get(key: string): Promise<StorageObject> {
    assertSafeStorageKey(key);
    try {
      const result = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      if (!result.Body) throw new NotFoundException('Arquivo não encontrado.');
      return {
        body: result.Body as Readable,
        contentType: result.ContentType ?? null,
        bytes: typeof result.ContentLength === 'number' ? result.ContentLength : null,
      };
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new NotFoundException('Arquivo não encontrado.');
    }
  }

  async delete(key: string): Promise<void> {
    assertSafeStorageKey(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async signedUrl(key: string, ttlSeconds?: number): Promise<string> {
    assertSafeStorageKey(key);
    const expiresIn = Math.max(30, Math.min(ttlSeconds ?? this.ttl, 3600));
    return this.signer(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: key }), { expiresIn });
  }

  async exists(key: string): Promise<boolean> {
    assertSafeStorageKey(key);
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return true;
    } catch {
      return false;
    }
  }

  publicUrl(key: string): string {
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
