import { Controller, Get, HttpStatus, Inject, NotFoundException, Param, Res } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../common/decorators/public.decorator.js';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { assertSafeStorageKey } from '../storage/storage.keys.js';
import { StorageService } from '../storage/storage.types.js';

const NOT_FOUND = 'Arquivo não encontrado.';
const MIN_TTL_SECONDS = 30;
const MAX_TTL_SECONDS = 3600;
const REDIRECT_CACHE_DIVISOR = 5;

@ApiTags('uploads')
@SkipThrottle()
@Controller('uploads')
export class PublicUploadsController {
  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly storage: StorageService,
  ) {}

  @Public()
  @Get('*path')
  @ApiExcludeEndpoint()
  async serve(@Param('path') path: string | string[] | undefined, @Res() res: Response): Promise<void> {
    if (this.storage.driver !== 's3') {
      throw new NotFoundException(NOT_FOUND);
    }
    const key = (Array.isArray(path) ? path.join('/') : (path ?? '')).replace(/^\/+|\/+$/g, '');
    if (!key) {
      throw new NotFoundException(NOT_FOUND);
    }
    assertSafeStorageKey(key);
    if (!(await this.storage.exists(key))) {
      throw new NotFoundException(NOT_FOUND);
    }
    const ttl = Math.max(MIN_TTL_SECONDS, Math.min(this.env.storage.signedUrlTtl, MAX_TTL_SECONDS));
    const target = await this.storage.signedUrl(key, ttl);
    res.setHeader('Cache-Control', `public, max-age=${Math.floor(ttl / REDIRECT_CACHE_DIVISOR)}`);
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.redirect(HttpStatus.FOUND, target);
  }
}
