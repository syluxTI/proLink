import type { Route, Routes } from '@angular/router';
import { adminGuard, authGuard, guestGuard, onboardingGuard } from './core/auth/auth.guard';
import { routePathsFor, type RouteKey } from './core/i18n/routes';

type Page = Omit<Route, 'path' | 'pathMatch'> & { key: RouteKey };

const PAGES: Page[] = [
  {
    key: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/login/login').then((m) => m.Login),
    data: { titleKey: 'seo.login.title', descriptionKey: 'seo.login.description' },
  },
  {
    key: 'plans',
    loadComponent: () => import('./features/plans/plans').then((m) => m.Plans),
    data: { titleKey: 'seo.plans.title', descriptionKey: 'seo.plans.description' },
  },
  {
    key: 'invite',
    loadComponent: () => import('./features/invite/invite').then((m) => m.Invite),
    data: { titleKey: 'seo.invite.title', descriptionKey: 'seo.invite.description', robots: 'noindex' },
  },
  {
    key: 'privacy',
    loadComponent: () => import('./features/legal/legal').then((m) => m.Legal),
    data: { slug: 'privacidade', titleKey: 'seo.privacy.title', descriptionKey: 'seo.privacy.description' },
  },
  {
    key: 'terms',
    loadComponent: () => import('./features/legal/legal').then((m) => m.Legal),
    data: { slug: 'termos', titleKey: 'seo.terms.title', descriptionKey: 'seo.terms.description' },
  },
  {
    key: 'billing',
    canActivate: [authGuard],
    loadComponent: () => import('./features/billing/billing').then((m) => m.Billing),
    data: { titleKey: 'seo.billing.title', descriptionKey: 'seo.billing.description', robots: 'noindex' },
  },
  {
    key: 'onboarding',
    canActivate: [authGuard],
    loadComponent: () => import('./features/onboarding/onboarding').then((m) => m.Onboarding),
    data: { titleKey: 'seo.onboarding.title', descriptionKey: 'seo.onboarding.description', robots: 'noindex' },
  },
  {
    key: 'dashboard',
    canActivate: [onboardingGuard],
    loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
    data: { titleKey: 'seo.dashboard.title', descriptionKey: 'seo.dashboard.description', robots: 'noindex' },
  },
  {
    key: 'campaigns',
    canActivate: [onboardingGuard],
    loadComponent: () => import('./features/campaigns/campaigns').then((m) => m.Campaigns),
    data: { titleKey: 'seo.campaigns.title', descriptionKey: 'seo.campaigns.description', robots: 'noindex' },
  },
  {
    key: 'admin',
    canActivate: [adminGuard],
    loadComponent: () => import('./features/admin/admin').then((m) => m.Admin),
    data: { titleKey: 'seo.admin.title', descriptionKey: 'seo.admin.description', robots: 'noindex' },
  },
  {
    key: 'notFound',
    loadComponent: () => import('./features/not-found/not-found').then((m) => m.NotFound),
    data: { titleKey: 'seo.notFound.title', descriptionKey: 'seo.notFound.description', robots: 'noindex' },
  },
];

function expand(pages: Page[]): Routes {
  const expanded = pages.flatMap(({ key, data, ...rest }) =>
    routePathsFor(key).map<Route>(({ base, path }) => ({
      ...rest,
      path,
      data: { ...data, routeKey: key, routeBase: base },
    })),
  );
  return expanded.sort((a, b) => (b.path ?? '').split('/').length - (a.path ?? '').split('/').length);
}

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./features/landing/landing').then((m) => m.Landing),
    data: { titleKey: 'seo.home.title', descriptionKey: 'seo.home.description' },
  },
  {
    path: '_render/trailer',
    data: { chrome: false, robots: 'noindex' },
    loadComponent: () => import('./features/render-trailer/render-trailer').then((m) => m.RenderTrailer),
  },
  {
    path: 'dev1109',
    data: { robots: 'noindex' },
    loadComponent: () => import('./features/dev-login/dev-login').then((m) => m.DevLogin),
  },
  ...expand(PAGES),
  {
    path: ':username',
    data: { chrome: false },
    loadComponent: () => import('./features/public-page/public-page').then((m) => m.PublicPage),
  },
  { path: '**', redirectTo: '404' },
];
