import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';

const CORRELATION_HEADER = 'x-correlation-id';

@Catch()
export class HubExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HubExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const header = request.headers[CORRELATION_HEADER];
    const correlationId = typeof header === 'string' && /^[\w-]{8,64}$/.test(header) ? header : null;

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const raw = typeof body === 'string' ? body : (body as { message?: unknown }).message;
      const messages = Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : [];
      const message = typeof raw === 'string' ? raw : (messages[0] ?? exception.message);
      response.status(status).json({
        error: {
          code: HttpStatus[status] ?? 'ERROR',
          message,
          details: messages.map((entry) => ({ field: '', message: entry })),
          correlationId,
        },
      });
      return;
    }

    this.logger.error(
      `Unhandled hub exception on ${request.method} ${request.originalUrl}`,
      exception instanceof Error ? exception.stack : String(exception),
    );
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'Falha no servidor', details: [], correlationId },
    });
  }
}
