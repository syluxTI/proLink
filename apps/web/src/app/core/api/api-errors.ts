import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { I18nService, type TranslationKey } from '../i18n/i18n.service';

const MESSAGE_KEYS: Record<string, TranslationKey> = {
  'username is already taken': 'error.usernameTaken',
  'profile already exists': 'error.usernameTaken',
  'create your profile before adding links': 'error.profileMissing',
  'profile not created yet': 'error.profileMissing',
  'a chave pix de recebimento ainda não foi configurada.': 'error.pixUnavailable',
  'this account has been deactivated': 'error.accountDisabled',
  'this account is no longer active': 'error.accountDisabled',
  'missing access token': 'error.unauthorized',
  'invalid or expired access token': 'error.unauthorized',
  'no session': 'error.unauthorized',
};

const STATUS_KEYS: Record<number, TranslationKey> = {
  0: 'error.network',
  401: 'error.unauthorized',
  403: 'error.forbidden',
  404: 'error.notFound',
  429: 'error.rateLimited',
  500: 'error.server',
  502: 'error.server',
  503: 'error.server',
  504: 'error.server',
};

@Injectable({ providedIn: 'root' })
export class ApiErrorService {
  private readonly i18n = inject(I18nService);

  message(error: unknown, fallbackKey: TranslationKey = 'error.generic'): string {
    const raw = this.rawMessage(error);
    const mapped = raw ? MESSAGE_KEYS[raw.trim().toLowerCase()] : undefined;
    if (mapped) return this.i18n.t(mapped);

    const status = error instanceof HttpErrorResponse ? error.status : this.statusOf(error);
    if (status !== null && status !== 400 && status !== 409 && STATUS_KEYS[status]) {
      return this.i18n.t(STATUS_KEYS[status]);
    }

    return this.i18n.t(fallbackKey);
  }

  private rawMessage(error: unknown): string | null {
    const body = (error as { error?: { message?: string | string[] } } | undefined)?.error;
    const message = body?.message;
    if (Array.isArray(message)) return message[0] ?? null;
    return typeof message === 'string' && message.trim() ? message : null;
  }

  private statusOf(error: unknown): number | null {
    const status = (error as { status?: unknown } | undefined)?.status;
    return typeof status === 'number' ? status : null;
  }
}
