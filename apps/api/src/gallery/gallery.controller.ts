import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import {
  TrailerLibraryService,
  type TrailerLibraryPageDto,
} from '../trailers/trailer-library.service.js';
import { GalleryQueryDto, TrailerQueryDto, type GalleryDetailDto, type GalleryPageDto } from './dto/gallery.dto.js';
import { GalleryService } from './gallery.service.js';

@ApiTags('gallery')
@ApiBearerAuth()
@Controller('gallery')
export class GalleryController {
  constructor(
    private readonly gallery: GalleryService,
    private readonly trailers: TrailerLibraryService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Lista paginada das mídias do usuário' })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: GalleryQueryDto): Promise<GalleryPageDto> {
    return this.gallery.list(user.id, { kind: query.kind, cursor: query.cursor, limit: query.limit });
  }

  @Get('trailers')
  @ApiOperation({ summary: 'Lista paginada dos mini-trailers guardados do usuário' })
  listTrailers(@CurrentUser() user: AuthenticatedUser, @Query() query: TrailerQueryDto): Promise<TrailerLibraryPageDto> {
    return this.trailers.list(user.id, { cursor: query.cursor, limit: query.limit });
  }

  @Post('trailers/:id/apply')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Aplica de novo o mini-trailer guardado no link de origem' })
  applyTrailer(@CurrentUser() user: AuthenticatedUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.trailers.apply(user.id, id);
  }

  @Delete('trailers/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Apaga de vez o mini-trailer guardado' })
  removeTrailer(@CurrentUser() user: AuthenticatedUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.trailers.remove(user.id, id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalhe de uma mídia do usuário' })
  detail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<GalleryDetailDto> {
    return this.gallery.detail(user.id, id);
  }

  @Get(':id/download')
  @ApiOperation({ summary: 'URL assinada (s3) ou stream (local) do arquivo' })
  async download(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile | { url: string; expiresInSeconds: number; fileName: string }> {
    const result = await this.gallery.download(user.id, id);
    if (result.mode === 'url') {
      return { url: result.url, expiresInSeconds: result.expiresInSeconds, fileName: result.fileName };
    }
    res.setHeader('Content-Type', result.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${result.fileName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    if (result.bytes !== null) res.setHeader('Content-Length', String(result.bytes));
    return new StreamableFile(result.body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Exclui a mídia do storage e desvincula de onde ela aparece na página' })
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.gallery.remove(user.id, id);
  }
}
