import { Controller, Get, Header } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../common/decorators/public.decorator.js';
import { FxService } from './fx.service.js';
import type { FxRates } from './fx.types.js';

@ApiTags('fx')
@Public()
@Controller('fx')
export class FxController {
  constructor(private readonly fx: FxService) {}

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get()
  @Header('Cache-Control', 'public, max-age=1800')
  @ApiOperation({ summary: 'Daily exchange rates against USD for the currencies the interface can display' })
  rates(): Promise<FxRates> {
    return this.fx.current();
  }
}
