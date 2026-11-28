import type { Routes } from '@angular/router';
import { authGuard, guestGuard, onboardingGuard } from './core/auth/auth.guard';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./features/landing/landing').then((m) => m.Landing),
    title: 'LoopGate — Todas as suas redes em uma tela',
  },
  {
    path: 'entrar',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/login/login').then((m) => m.Login),
    title: 'Entrar — LoopGate',
  },
  {
    path: 'planos',
    loadComponent: () => import('./features/plans/plans').then((m) => m.Plans),
    title: 'Planos — LoopGate',
  },
  {
    path: 'privacidade',
    data: { slug: 'privacidade' },
    loadComponent: () => import('./features/legal/legal').then((m) => m.Legal),
    title: 'Política de privacidade — LoopGate',
  },
  {
    path: 'termos',
    data: { slug: 'termos' },
    loadComponent: () => import('./features/legal/legal').then((m) => m.Legal),
    title: 'Termos de serviço — LoopGate',
  },
  {
    path: 'app/assinatura',
    canActivate: [authGuard],
    loadComponent: () => import('./features/billing/billing').then((m) => m.Billing),
    title: 'Assinatura — LoopGate',
  },
  {
    path: 'app/comecar',
    canActivate: [authGuard],
    loadComponent: () => import('./features/onboarding/onboarding').then((m) => m.Onboarding),
    title: 'Criar sua página — LoopGate',
  },
  {
    path: 'app',
    canActivate: [onboardingGuard],
    loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
    title: 'Painel — LoopGate',
  },
  {
    path: '__preview',
    loadComponent: () => import('./features/modal-preview/modal-preview').then((m) => m.ModalPreview),
    title: 'Prévia dos modais',
  },
  {
    path: '404',
    loadComponent: () => import('./features/not-found/not-found').then((m) => m.NotFound),
    title: 'Página não encontrada — LoopGate',
  },
  {
    path: ':username',
    data: { chrome: false },
    loadComponent: () => import('./features/public-page/public-page').then((m) => m.PublicPage),
  },
  { path: '**', redirectTo: '404' },
];
