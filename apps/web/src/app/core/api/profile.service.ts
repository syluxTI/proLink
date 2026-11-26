import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './api.config';
import type { CreateProfilePayload, Profile, UpdateProfilePayload } from './api.types';

@Injectable({ providedIn: 'root' })
export class ProfileService {
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(API_URL)}/me/profile`;

  getMine(): Promise<Profile> {
    return firstValueFrom(this.http.get<Profile>(this.base));
  }

  checkUsername(username: string): Promise<{ username: string; available: boolean }> {
    const params = new HttpParams().set('username', username);
    return firstValueFrom(this.http.get<{ username: string; available: boolean }>(`${this.base}/username-available`, { params }));
  }

  create(payload: CreateProfilePayload): Promise<Profile> {
    return firstValueFrom(this.http.post<Profile>(this.base, payload));
  }

  update(payload: UpdateProfilePayload): Promise<Profile> {
    return firstValueFrom(this.http.patch<Profile>(this.base, payload));
  }
}
