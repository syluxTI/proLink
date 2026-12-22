import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../decorators/current-user.decorator.js';
import { EntitlementsService } from '../../billing/entitlements.service.js';
import type { PremiumFeature } from '../../billing/entitlements.js';

export const PREMIUM_FEATURE_KEY = 'premiumFeatures';

export const RequiresPremium = (...features: PremiumFeature[]) => SetMetadata(PREMIUM_FEATURE_KEY, features);

@Injectable()
export class PremiumGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly entitlements: EntitlementsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) throw new UnauthorizedException('Missing access token');

    const features =
      this.reflector.getAllAndOverride<PremiumFeature[]>(PREMIUM_FEATURE_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    const access = await this.entitlements.state(request.user.id);
    const allowed = features.length === 0 ? access.premium : features.every((feature) => access.features[feature]);
    if (!allowed) {
      throw new ForbiddenException(access.reason ?? 'Assine um plano ativo para usar os recursos premium.');
    }
    return true;
  }
}
