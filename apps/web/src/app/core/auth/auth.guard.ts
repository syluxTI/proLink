import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { BillingService } from '../api/billing.service';
import { LocalizedRoutes } from '../i18n/localized-routes';
import { AuthService } from './auth.service';

export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const urls = inject(LocalizedRoutes);
  await auth.restore();
  if (auth.isAuthenticated()) return true;
  return router.createUrlTree([urls.login()], { queryParams: { next: state.url } });
};

export const onboardingGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const urls = inject(LocalizedRoutes);
  await auth.restore();
  if (!auth.isAuthenticated()) return router.createUrlTree([urls.login()]);
  if (auth.user()?.hasProfile) return true;
  return router.createUrlTree([urls.onboarding()]);
};

export const activePlanGuard: CanActivateFn = async () => {
  const billing = inject(BillingService);
  const router = inject(Router);
  const urls = inject(LocalizedRoutes);
  const subscription = await billing
    .overview()
    .then((overview) => overview.subscription)
    .catch(() => null);
  if (!subscription || (subscription.status !== 'EXPIRED' && subscription.status !== 'CANCELED')) return true;
  return router.createUrlTree([urls.billing()], { queryParams: { bloqueado: subscription.plan } });
};

export const adminGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const urls = inject(LocalizedRoutes);
  await auth.restore();
  if (!auth.isAuthenticated()) return router.createUrlTree([urls.login()], { queryParams: { next: state.url } });
  return auth.user()?.role === 'ADMIN' ? true : router.createUrlTree([urls.dashboard()]);
};

export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const urls = inject(LocalizedRoutes);
  await auth.restore();
  return auth.isAuthenticated() ? router.createUrlTree([urls.dashboard()]) : true;
};
