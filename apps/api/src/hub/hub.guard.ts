import { type CanActivate, type ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { HUB_COOKIE, HubAuthService, type HubRequest } from './hub-auth.service.js';

export const HUB_OPEN_KEY = 'hubOpen';
export const HubOpen = () => SetMetadata(HUB_OPEN_KEY, true);

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class HubGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: HubAuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<HubRequest>();
    const origin = request.headers.origin;
    if (origin) {
      if (!this.auth.originAllowed(origin)) throw new ForbiddenException('Origem não autorizada para o hub');
    } else if (!SAFE_METHODS.has(request.method.toUpperCase())) {
      throw new ForbiddenException('Requisição sem origem não é aceita pelo hub');
    }
    const open = this.reflector.getAllAndOverride<boolean>(HUB_OPEN_KEY, [context.getHandler(), context.getClass()]);
    if (open) return true;
    request.hubSession = await this.auth.verify(readHubCookie(request));
    return true;
  }
}

export function readHubCookie(request: HubRequest): string | undefined {
  const cookies = (request as HubRequest & { cookies?: Record<string, string> }).cookies ?? {};
  const value = cookies[HUB_COOKIE];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
