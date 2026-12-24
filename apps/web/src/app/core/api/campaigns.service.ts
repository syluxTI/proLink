import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './api.config';
import type {
  AuthorizeCampaignPayload,
  Campaign,
  CampaignReport,
  CreditStatement,
  SaveCampaignPayload,
} from './campaigns.types';

@Injectable({ providedIn: 'root' })
export class CampaignsService {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_URL);

  readonly statementState = signal<CreditStatement | null>(null);

  current(): Promise<Campaign> {
    return firstValueFrom(this.http.get<Campaign>(`${this.base}/campaigns/current`));
  }

  save(payload: SaveCampaignPayload): Promise<Campaign> {
    return firstValueFrom(this.http.put<Campaign>(`${this.base}/campaigns/current`, payload));
  }

  authorize(payload: AuthorizeCampaignPayload): Promise<Campaign> {
    return firstValueFrom(this.http.post<Campaign>(`${this.base}/campaigns/current/authorization`, payload));
  }

  submit(): Promise<Campaign> {
    return firstValueFrom(this.http.post<Campaign>(`${this.base}/campaigns/current/submit`, null));
  }

  withdraw(id: string): Promise<Campaign> {
    return firstValueFrom(this.http.post<Campaign>(`${this.base}/campaigns/${id}/withdraw`, null));
  }

  report(id: string): Promise<CampaignReport> {
    return firstValueFrom(this.http.get<CampaignReport>(`${this.base}/campaigns/${id}/report`));
  }

  pause(id: string): Promise<Campaign> {
    return firstValueFrom(this.http.post<Campaign>(`${this.base}/campaigns/${id}/pause`, null));
  }

  resume(id: string): Promise<Campaign> {
    return firstValueFrom(this.http.post<Campaign>(`${this.base}/campaigns/${id}/resume`, null));
  }

  history(): Promise<Campaign[]> {
    return firstValueFrom(this.http.get<Campaign[]>(`${this.base}/campaigns`));
  }

  async statement(): Promise<CreditStatement> {
    const data = await firstValueFrom(this.http.get<CreditStatement>(`${this.base}/credits`));
    this.statementState.set(data);
    return data;
  }
}
