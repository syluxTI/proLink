import { Controller, ForbiddenException, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, type AuthenticatedUser } from '../common/decorators/current-user.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('payments')
@ApiBearerAuth()
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly prisma: PrismaService,
  ) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('sync')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Force a Gmail sweep for incoming transfers (admin)' })
  sync(@CurrentUser() user: AuthenticatedUser) {
    this.assertAdmin(user);
    return this.payments.sync();
  }

  @Get()
  @ApiOperation({ summary: 'Last transfers read from the inbox (admin)' })
  async list(@CurrentUser() user: AuthenticatedUser, @Query('unmatched') unmatched?: string) {
    this.assertAdmin(user);
    const rows = await this.prisma.payment.findMany({
      where: unmatched === 'true' ? { orderId: null } : {},
      orderBy: { receivedAt: 'desc' },
      take: 50,
      select: {
        id: true,
        receivedAt: true,
        subject: true,
        kind: true,
        amountCents: true,
        payerName: true,
        payerDocument: true,
        matchScore: true,
        orderId: true,
        order: { select: { reference: true, plan: true, status: true, payerName: true } },
      },
    });
    return { payments: rows };
  }

  private assertAdmin(user: AuthenticatedUser): void {
    if (user.role !== 'ADMIN') {
      throw new ForbiddenException('Admin access required');
    }
  }
}
