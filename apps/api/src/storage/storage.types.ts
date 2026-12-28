import type { Readable } from 'node:stream';

export type StorageDriverName = 'local' | 's3';

export type StorageBody = Buffer | Readable;

export interface PutObjectOptions {
  contentType: string;
  cacheControl?: string;
  checksum?: string;
  contentLength?: number;
}

export interface StorageObject {
  body: Readable;
  contentType: string | null;
  bytes: number | null;
}

export abstract class StorageService {
  abstract readonly driver: StorageDriverName;
  abstract put(key: string, body: StorageBody, options: PutObjectOptions): Promise<void>;
  abstract get(key: string): Promise<StorageObject>;
  abstract delete(key: string): Promise<void>;
  abstract signedUrl(key: string, ttlSeconds?: number, downloadName?: string): Promise<string>;
  abstract exists(key: string): Promise<boolean>;
  abstract publicUrl(key: string): string;
}
