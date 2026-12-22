import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './api.config';
import type { ReviewCampaign } from './admin.types';

@Injectable({ providedIn: 'root' })
export class AdminCampaignsService {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_URL);

  queue(): Promise<ReviewCampaign[]> {
    return firstValueFrom(this.http.get<ReviewCampaign[]>(`${this.base}/admin/campaigns/review`));
  }

  approve(id: string): Promise<ReviewCampaign> {
    return firstValueFrom(this.http.post<ReviewCampaign>(`${this.base}/admin/campaigns/${id}/approve`, null));
  }

  reject(id: string, reason: string): Promise<ReviewCampaign> {
    return firstValueFrom(this.http.post<ReviewCampaign>(`${this.base}/admin/campaigns/${id}/reject`, { reason }));
  }
}
