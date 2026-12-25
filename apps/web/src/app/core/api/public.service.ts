import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './api.config';
import type { PublicPage } from './api.types';

export interface VisitRegistration {
  reference: string | null;
}

@Injectable({ providedIn: 'root' })
export class PublicService {
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(API_URL)}/p`;

  getPage(username: string): Promise<PublicPage> {
    return firstValueFrom(this.http.get<PublicPage>(`${this.base}/${encodeURIComponent(username)}`));
  }

  registerVisit(username: string, gclid: string): Promise<VisitRegistration> {
    return firstValueFrom(
      this.http.post<VisitRegistration>(`${this.base}/${encodeURIComponent(username)}/visit`, { gclid }),
    );
  }

  registerClick(username: string, linkId: string): void {
    this.http
      .post<void>(`${this.base}/${encodeURIComponent(username)}/links/${linkId}/click`, null)
      .subscribe({ error: () => undefined });
  }
}
