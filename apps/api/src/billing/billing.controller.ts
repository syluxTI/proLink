import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../common/decorators/public.decorator.js';
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import { BillingService } from './billing.service.js';
import { EntitlementsService } from './entitlements.service.js';
import { CheckoutDto, CreditCheckoutDto } from './dto/billing.dto.js';

@ApiTags('billing')
@Controller('billing')
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly entitlements: EntitlementsService,
  ) {}

  @Public()
  @Get('plans')
  @ApiOperation({ summary: 'Public plan catalogue and payment method' })
  plans() {
    return this.billing.catalog();
  }

  @ApiBearerAuth()
  @Get('subscription')
  @ApiOperation({ summary: 'Current subscription, open order and recent history' })
  overview(@CurrentUser() user: AuthenticatedUser) {
    return this.billing.overview(user.id);
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 240, ttl: 60_000 } })
  @Get('entitlements')
  @ApiOperation({ summary: 'Single source of truth for what the signed-in user may use' })
  access(@CurrentUser() user: AuthenticatedUser) {
    return this.entitlements.state(user.id);
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @Post('checkout')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Open an order and return the Pix instructions' })
  checkout(@CurrentUser() user: AuthenticatedUser, @Body() dto: CheckoutDto) {
    return this.billing.checkout(user.id, dto);
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @Post('credits/checkout')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Open an order for a traffic credit pack and return the Pix instructions' })
  checkoutCredit(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreditCheckoutDto) {
    return this.billing.checkoutCredit(user.id, dto);
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 240, ttl: 60_000 } })
  @Get('orders/:id')
  @ApiOperation({ summary: 'Poll an order while the payment is being matched' })
  orderStatus(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.billing.orderStatus(user.id, id);
  }

  @ApiBearerAuth()
  @Post('orders/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Give up on an open order' })
  cancelOrder(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.billing.cancelOrder(user.id, id);
  }
}
