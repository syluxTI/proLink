import {
  BadRequestException,
  Controller,
  HttpCode,
  HttpStatus,
  ParseFilePipeBuilder,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import { EntitlementsService } from '../billing/entitlements.service.js';
import { assertAllowedUpload, mediaKindForMime } from '../storage/storage.keys.js';
import { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES, UploadsService, type UploadKind } from './uploads.service.js';

const KINDS: UploadKind[] = ['avatar', 'background', 'cover'];

export const FREE_UPLOAD_KINDS: readonly UploadKind[] = ['avatar'];

@ApiTags('uploads')
@ApiBearerAuth()
@Controller('me/uploads')
export class UploadsController {
  constructor(
    private readonly uploads: UploadsService,
    private readonly entitlements: EntitlementsService,
  ) {}

  @Throttle({ default: { limit: 40, ttl: 3_600_000 } })
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_VIDEO_BYTES, files: 1 } }))
  async upload(
    @CurrentUser() user: AuthenticatedUser,
    @Query('kind') kind: string | undefined,
    @UploadedFile(new ParseFilePipeBuilder().build({ errorHttpStatusCode: HttpStatus.BAD_REQUEST, fileIsRequired: true }))
    file: Express.Multer.File,
  ) {
    const resolvedKind = (kind ?? 'cover') as UploadKind;
    if (!KINDS.includes(resolvedKind)) {
      throw new BadRequestException('Tipo de imagem inválido.');
    }
    if (!FREE_UPLOAD_KINDS.includes(resolvedKind)) {
      await this.entitlements.assert(user.id, 'VISUAL_EDITING');
    }
    const mediaKind = mediaKindForMime(file.mimetype);
    if (!mediaKind) {
      throw new BadRequestException('Tipo de arquivo não suportado.');
    }
    assertAllowedUpload(file.mimetype, file.size);
    const context = { userId: user.id, mimeType: file.mimetype, originalName: file.originalname ?? null };

    if (mediaKind === 'VIDEO') {
      if (resolvedKind !== 'cover') {
        throw new BadRequestException('Vídeo só é permitido como capa da telinha.');
      }
      return this.uploads.storeVideo(file.buffer, context);
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new BadRequestException('A imagem deve ter no máximo 5 MB.');
    }
    return this.uploads.store(resolvedKind, file.buffer, context);
  }
}
