import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { type ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling, withNavigationErrorHandler } from '@angular/router';
import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth.interceptor';
import { AuthService } from './core/auth/auth.service';
import { ConsentService } from './core/consent/consent.service';
import { I18nService } from './core/i18n/i18n.service';
import { LocationTracker } from './core/geo/location-tracker.service';
import { recoverFromStaleChunk } from './core/routing/stale-chunk';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'top', anchorScrolling: 'enabled' }),
      withNavigationErrorHandler((failure) => recoverFromStaleChunk(failure, inject(DOCUMENT).defaultView)),
    ),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor])),
    provideAppInitializer(() => inject(ConsentService).restore()),
    provideAppInitializer(() => inject(I18nService).init()),
    provideAppInitializer(() => inject(AuthService).restore()),
    provideAppInitializer(() => inject(LocationTracker).start()),
  ],
};
