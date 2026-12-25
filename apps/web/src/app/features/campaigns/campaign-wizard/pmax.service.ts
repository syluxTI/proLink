import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../../../core/api/api.config';
import type {
  PmaxAdCopy,
  PmaxCopyRequest,
  PmaxDraft,
  PmaxDraftPayload,
  PmaxPublishResult,
  PmaxReadiness,
  PmaxRequirement,
} from './pmax.types';

@Injectable({ providedIn: 'root' })
export class PmaxCampaignService {
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(API_URL)}/campaigns/current/performance-max`;

  async draft(): Promise<PmaxDraft | null> {
    try {
      return await firstValueFrom(this.http.get<PmaxDraft>(this.base));
    } catch {
      return null;
    }
  }

  save(payload: PmaxDraftPayload): Promise<PmaxDraft> {
    return firstValueFrom(this.http.put<PmaxDraft>(this.base, payload));
  }

  async saveQuietly(payload: PmaxDraftPayload): Promise<PmaxDraft | null> {
    try {
      return await this.save(payload);
    } catch {
      return null;
    }
  }

  async requirements(): Promise<PmaxRequirement[]> {
    try {
      const readiness = await firstValueFrom(this.http.get<PmaxReadiness>(`${this.base}/requirements`));
      return (readiness?.missing ?? []).filter((item): item is PmaxRequirement => !!item && typeof item.code === 'string');
    } catch {
      return [];
    }
  }

  async suggestCopy(payload: PmaxCopyRequest): Promise<PmaxAdCopy | null> {
    try {
      const copy = await firstValueFrom(this.http.post<Partial<PmaxAdCopy>>(`${this.base}/copy`, payload));
      if (!copy) return null;
      return {
        headlines: copy.headlines ?? [],
        longHeadlines: copy.longHeadlines ?? [],
        descriptions: copy.descriptions ?? [],
      };
    } catch {
      return null;
    }
  }

  publish(payload: PmaxDraftPayload): Promise<PmaxPublishResult> {
    return firstValueFrom(this.http.post<PmaxPublishResult>(`${this.base}/publish`, payload));
  }
}
