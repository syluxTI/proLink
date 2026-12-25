import { Body, Controller, Get, Header, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../common/decorators/public.decorator.js';
import { RegisterVisitDto } from './dto/register-visit.dto.js';
import { PublicService } from './public.service.js';

@ApiTags('public')
@Public()
@Controller('p')
export class PublicController {
  constructor(private readonly pages: PublicService) {}

  @Get(':username')
  @Header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60')
  page(@Param('username') username: string) {
    return this.pages.getPage(username);
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post(':username/visit')
  @HttpCode(HttpStatus.OK)
  visit(@Param('username') username: string, @Body() body: RegisterVisitDto) {
    return this.pages.registerVisit(username, body.gclid);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post(':username/links/:id/click')
  @HttpCode(HttpStatus.NO_CONTENT)
  click(@Param('username') username: string, @Param('id', new ParseUUIDPipe({ version: '4' })) id: string, @Req() req: Request) {
    return this.pages.registerClick(username, id, { referrer: req.headers.referer, userAgent: req.headers['user-agent'] });
  }
}
