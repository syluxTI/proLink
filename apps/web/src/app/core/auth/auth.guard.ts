import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.restore();
  if (auth.isAuthenticated()) return true;
  return router.createUrlTree(['/entrar'], { queryParams: { next: state.url } });
};

export const onboardingGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.restore();
  if (!auth.isAuthenticated()) return router.createUrlTree(['/entrar']);
  if (auth.user()?.hasProfile) return true;
  return router.createUrlTree(['/app/comecar']);
};

export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.restore();
  return auth.isAuthenticated() ? router.createUrlTree(['/app']) : true;
};
