import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { assertSafeStorageKey } from './storage.keys.js';
import { StorageService, type PutObjectOptions, type StorageBody, type StorageObject } from './storage.types.js';

@Injectable()
export class LocalStorageService extends StorageService {
  readonly driver = 'local' as const;
  readonly root: string;

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {
    super();
    this.root = resolve(env.uploadsDir);
  }

  private pathFor(key: string): string {
    assertSafeStorageKey(key);
    const full = resolve(this.root, key);
    const fence = this.root.endsWith(sep) ? this.root : `${this.root}${sep}`;
    if (full !== this.root && !full.startsWith(fence)) {
      throw new BadRequestException('Chave de arquivo inválida.');
    }
    return full;
  }

  async put(key: string, body: StorageBody, _options: PutObjectOptions): Promise<void> {
    const file = this.pathFor(key);
    await mkdir(dirname(file), { recursive: true });
    if (Buffer.isBuffer(body)) {
      await writeFile(file, body);
      return;
    }
    await pipeline(body, createWriteStream(file));
  }

  async get(key: string): Promise<StorageObject> {
    const file = this.pathFor(key);
    let bytes: number;
    try {
      bytes = (await stat(file)).size;
    } catch {
      throw new NotFoundException('Arquivo não encontrado.');
    }
    return { body: createReadStream(file), contentType: null, bytes };
  }

  async delete(key: string): Promise<void> {
    await unlink(this.pathFor(key)).catch(() => undefined);
  }

  async signedUrl(key: string, _ttlSeconds?: number, _downloadName?: string): Promise<string> {
    return this.publicUrl(key);
  }

  async exists(key: string): Promise<boolean> {
    try {
      await stat(this.pathFor(key));
      return true;
    } catch {
      return false;
    }
  }

  publicUrl(key: string): string {
    assertSafeStorageKey(key);
    return `/${this.env.apiPrefix}/uploads/${key}`;
  }
}
