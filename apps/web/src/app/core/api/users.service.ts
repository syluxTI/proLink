import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './api.config';

export interface RecordLocationPayload {
  latitude: number;
  longitude: number;
  accuracy?: number;
}

export interface LocationHistory {
  count: number;
  latest: { latitude: number; longitude: number; accuracy: number | null; recordedAt: string };
}

@Injectable({ providedIn: 'root' })
export class UsersService {
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(API_URL)}/me`;

  recordLocation(payload: RecordLocationPayload): Promise<LocationHistory> {
    return firstValueFrom(this.http.post<LocationHistory>(`${this.base}/locations`, payload));
  }
}
