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
import { MAX_VIDEO_BYTES, UploadsService, type UploadKind } from './uploads.service.js';

const MAX_BYTES = 5 * 1024 * 1024;
const VIDEO_MIME = /^video\/(mp4|webm|quicktime)$/i;
const KINDS: UploadKind[] = ['avatar', 'background', 'cover'];

@ApiTags('uploads')
@ApiBearerAuth()
@Controller('me/uploads')
export class UploadsController {
  constructor(private readonly uploads: UploadsService) {}

  @Throttle({ default: { limit: 40, ttl: 3_600_000 } })
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_VIDEO_BYTES, files: 1 } }))
  async upload(
    @Query('kind') kind: string | undefined,
    @UploadedFile(new ParseFilePipeBuilder().build({ errorHttpStatusCode: HttpStatus.BAD_REQUEST, fileIsRequired: true }))
    file: Express.Multer.File,
  ) {
    const resolvedKind = (kind ?? 'cover') as UploadKind;
    if (!KINDS.includes(resolvedKind)) {
      throw new BadRequestException('Tipo de imagem inválido.');
    }
    if (VIDEO_MIME.test(file.mimetype)) {
      if (resolvedKind !== 'cover') {
        throw new BadRequestException('Vídeo só é permitido como capa da telinha.');
      }
      return this.uploads.storeVideo(file.buffer);
    }
    if (file.size > MAX_BYTES) {
      throw new BadRequestException('A imagem deve ter no máximo 5 MB.');
    }
    return this.uploads.store(resolvedKind, file.buffer);
  }
}
