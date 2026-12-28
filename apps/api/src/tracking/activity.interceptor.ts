import { type CallHandler, type ExecutionContext, HttpException, Inject, Injectable, type NestInterceptor } from '@nestjs/common';
import type { Response } from 'express';
import { type Observable, tap } from 'rxjs';
import type { AuthenticatedRequest } from '../common/decorators/current-user.decorator.js';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { activityType, routePattern } from './activity-type.js';
import { TrackingService } from './tracking.service.js';

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const SILENT = new Set(['POST /me/pulse']);

@Injectable()
export class ActivityInterceptor implements NestInterceptor {
  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly tracking: TrackingService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedRequest>();
    const response = http.getResponse<Response>();
    return next.handle().pipe(
      tap({
        next: () => this.observe(request, response.statusCode),
        error: (error: unknown) => this.observe(request, error instanceof HttpException ? error.getStatus() : 500),
      }),
    );
  }

  private observe(request: AuthenticatedRequest, status: number): void {
    const user = request.user;
    if (!user) return;
    const method = request.method.toUpperCase();
    if (READ_METHODS.has(method)) {
      void this.tracking.touch(user.id, request);
      return;
    }
    const pattern = routePattern(request.originalUrl, this.env.apiPrefix);
    const type = activityType(method, pattern);
    if (SILENT.has(type)) return;
    void this.tracking.record(user.id, request, { type, method, path: pattern, status });
  }
}
