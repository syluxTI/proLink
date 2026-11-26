import { HttpErrorResponse, type HttpInterceptorFn, type HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { API_URL } from '../api/api.config';
import { AuthService, SKIP_AUTH_REFRESH } from './auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const apiUrl = inject(API_URL);
  const auth = inject(AuthService);

  if (!req.url.startsWith(apiUrl)) {
    return next(req);
  }

  const decorate = (request: HttpRequest<unknown>, token: string | null) => {
    let headers = request.headers.set('X-Requested-With', 'XMLHttpRequest');
    if (token) headers = headers.set('Authorization', `Bearer ${token}`);
    return request.clone({ headers });
  };

  return next(decorate(req, auth.accessToken)).pipe(
    catchError((error: unknown) => {
      const is401 = error instanceof HttpErrorResponse && error.status === 401;
      if (!is401 || req.context.get(SKIP_AUTH_REFRESH)) {
        return throwError(() => error);
      }
      return from(auth.refresh()).pipe(
        switchMap((token) => {
          if (!token) return throwError(() => error);
          return next(decorate(req, token));
        }),
      );
    }),
  );
};
