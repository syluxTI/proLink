import 'reflect-metadata';
import { ForbiddenException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PremiumGuard, RequiresPremium, PREMIUM_FEATURE_KEY } from './premium.guard.js';
import { featureMatrix, LOCKED_LIMITS, type AccessView } from '../../billing/entitlements.js';
import type { EntitlementsService } from '../../billing/entitlements.service.js';
import type { AuthenticatedUser } from '../decorators/current-user.decorator.js';

const PAID_LIMITS = { maxLinks: 30, aiTrailers: true, customBackground: true, customDomain: false, prioritySupport: false };

function access(premium: boolean): AccessView {
  const limits = premium ? PAID_LIMITS : LOCKED_LIMITS;
  return {
    state: premium ? 'SUBSCRIPTION_ACTIVE' : 'TRIAL_EXPIRED',
    premium,
    plan: premium ? 'MONTHLY' : 'FREE_TRIAL',
    planName: premium ? 'Mensal' : 'Teste',
    status: premium ? 'ACTIVE' : 'EXPIRED',
    startedAt: new Date().toISOString(),
    currentPeriodEnd: new Date().toISOString(),
    daysLeft: premium ? 20 : 0,
    trialUsed: true,
    trialDays: 7,
    features: featureMatrix(premium, limits),
    limits,
    reason: premium ? null : 'Seu período de teste terminou.',
  };
}

function context(user: AuthenticatedUser | undefined, handler: () => void): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
    getHandler: () => handler,
    getClass: () => class Anything {},
  } as unknown as ExecutionContext;
}

const user: AuthenticatedUser = { id: 'user-1', email: 'maria@example.com', role: 'USER' };

describe('PremiumGuard', () => {
  let entitlements: { state: ReturnType<typeof vi.fn> };
  let guard: PremiumGuard;

  beforeEach(() => {
    entitlements = { state: vi.fn() };
    guard = new PremiumGuard(new Reflector(), entitlements as unknown as EntitlementsService);
  });

  function handlerFor(...features: Parameters<typeof RequiresPremium>) {
    const handler = () => undefined;
    RequiresPremium(...features)(handler);
    return handler;
  }

  it('exposes the requested features as route metadata', () => {
    const handler = handlerFor('AI_GENERATION');
    expect(Reflect.getMetadata(PREMIUM_FEATURE_KEY, handler)).toEqual(['AI_GENERATION']);
  });

  it('lets an active subscriber through', async () => {
    entitlements.state.mockResolvedValue(access(true));
    await expect(guard.canActivate(context(user, handlerFor('AI_GENERATION')))).resolves.toBe(true);
    expect(entitlements.state).toHaveBeenCalledWith('user-1');
  });

  it('blocks a user whose trial expired without a subscription', async () => {
    entitlements.state.mockResolvedValue(access(false));
    await expect(guard.canActivate(context(user, handlerFor('AI_MEDIA_EDITING')))).rejects.toThrow(ForbiddenException);
    await expect(guard.canActivate(context(user, handlerFor('VISUAL_EDITING')))).rejects.toThrow(/teste terminou/i);
  });

  it('falls back to the premium flag when no feature is declared', async () => {
    const bare = () => undefined;
    entitlements.state.mockResolvedValue(access(false));
    await expect(guard.canActivate(context(user, bare))).rejects.toThrow(ForbiddenException);
    entitlements.state.mockResolvedValue(access(true));
    await expect(guard.canActivate(context(user, bare))).resolves.toBe(true);
  });

  it('requires an authenticated user', async () => {
    await expect(guard.canActivate(context(undefined, handlerFor('AI_GENERATION')))).rejects.toThrow(UnauthorizedException);
    expect(entitlements.state).not.toHaveBeenCalled();
  });

  it('requires every declared feature at once', async () => {
    entitlements.state.mockResolvedValue({ ...access(true), features: { ...featureMatrix(true, PAID_LIMITS), AI_GENERATION: false } });
    await expect(guard.canActivate(context(user, handlerFor('VISUAL_EDITING', 'AI_GENERATION')))).rejects.toThrow(ForbiddenException);
  });
});
