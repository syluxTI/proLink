import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './api.config';
import type { Platform, SavedSocialIcon } from './api.types';

export interface SocialIconPayload {
  platform: Platform;
  url: string;
}

@Injectable({ providedIn: 'root' })
export class SocialIconsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(API_URL)}/me/social-icons`;

  list(): Promise<SavedSocialIcon[]> {
    return firstValueFrom(this.http.get<SavedSocialIcon[]>(this.base));
  }

  create(payload: SocialIconPayload): Promise<SavedSocialIcon[]> {
    return firstValueFrom(this.http.post<SavedSocialIcon[]>(this.base, payload));
  }

  update(id: string, payload: Partial<SocialIconPayload>): Promise<SavedSocialIcon[]> {
    return firstValueFrom(this.http.patch<SavedSocialIcon[]>(`${this.base}/${id}`, payload));
  }

  remove(id: string): Promise<SavedSocialIcon[]> {
    return firstValueFrom(this.http.delete<SavedSocialIcon[]>(`${this.base}/${id}`));
  }

  reorder(ids: string[]): Promise<SavedSocialIcon[]> {
    return firstValueFrom(this.http.put<SavedSocialIcon[]>(`${this.base}/order`, { ids }));
  }
}
