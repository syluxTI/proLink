import type { Routes } from '@angular/router';
import { authGuard, guestGuard, onboardingGuard } from './core/auth/auth.guard';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./features/landing/landing').then((m) => m.Landing),
    data: { titleKey: 'seo.home.title', descriptionKey: 'seo.home.description' },
  },
  {
    path: 'entrar',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/login/login').then((m) => m.Login),
    data: { titleKey: 'seo.login.title', descriptionKey: 'seo.login.description' },
  },
  {
    path: 'planos',
    loadComponent: () => import('./features/plans/plans').then((m) => m.Plans),
    data: { titleKey: 'seo.plans.title', descriptionKey: 'seo.plans.description' },
  },
  {
    path: 'privacidade',
    data: { slug: 'privacidade', titleKey: 'seo.privacy.title', descriptionKey: 'seo.privacy.description' },
    loadComponent: () => import('./features/legal/legal').then((m) => m.Legal),
  },
  {
    path: 'termos',
    data: { slug: 'termos', titleKey: 'seo.terms.title', descriptionKey: 'seo.terms.description' },
    loadComponent: () => import('./features/legal/legal').then((m) => m.Legal),
  },
  {
    path: 'app/assinatura',
    canActivate: [authGuard],
    loadComponent: () => import('./features/billing/billing').then((m) => m.Billing),
    data: { titleKey: 'seo.billing.title', descriptionKey: 'seo.billing.description', robots: 'noindex' },
  },
  {
    path: 'app/comecar',
    canActivate: [authGuard],
    loadComponent: () => import('./features/onboarding/onboarding').then((m) => m.Onboarding),
    data: { titleKey: 'seo.onboarding.title', descriptionKey: 'seo.onboarding.description', robots: 'noindex' },
  },
  {
    path: 'app',
    canActivate: [onboardingGuard],
    loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
    data: { titleKey: 'seo.dashboard.title', descriptionKey: 'seo.dashboard.description', robots: 'noindex' },
  },
  {
    path: '404',
    loadComponent: () => import('./features/not-found/not-found').then((m) => m.NotFound),
    data: { titleKey: 'seo.notFound.title', descriptionKey: 'seo.notFound.description', robots: 'noindex' },
  },
  {
    path: ':username',
    data: { chrome: false },
    loadComponent: () => import('./features/public-page/public-page').then((m) => m.PublicPage),
  },
  { path: '**', redirectTo: '404' },
];
