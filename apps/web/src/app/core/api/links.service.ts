import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './api.config';
import type { CreateLinkPayload, LayoutItem, Link, UpdateLinkPayload } from './api.types';

@Injectable({ providedIn: 'root' })
export class LinksService {
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(API_URL)}/me/links`;

  list(): Promise<Link[]> {
    return firstValueFrom(this.http.get<Link[]>(this.base));
  }

  create(payload: CreateLinkPayload): Promise<Link> {
    return firstValueFrom(this.http.post<Link>(this.base, payload));
  }

  update(id: string, payload: UpdateLinkPayload): Promise<Link> {
    return firstValueFrom(this.http.patch<Link>(`${this.base}/${id}`, payload));
  }

  remove(id: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`${this.base}/${id}`));
  }

  reorder(ids: string[]): Promise<Link[]> {
    return firstValueFrom(this.http.put<Link[]>(`${this.base}/order`, { ids }));
  }

  updateLayout(items: LayoutItem[]): Promise<Link[]> {
    return firstValueFrom(this.http.put<Link[]>(`${this.base}/layout`, { items }));
  }

  generateTrailer(id: string, notes?: string, mode: 'standard' | 'hype' = 'standard'): Promise<Link> {
    return firstValueFrom(this.http.post<Link>(`${this.base}/${id}/trailer`, { ...(notes ? { notes } : {}), mode }));
  }

  removeTrailer(id: string): Promise<Link> {
    return firstValueFrom(this.http.delete<Link>(`${this.base}/${id}/trailer`));
  }

  refreshPreview(id: string): Promise<Link> {
    return firstValueFrom(this.http.post<Link>(`${this.base}/${id}/preview`, {}));
  }

  capabilities(): Promise<{ claude: boolean }> {
    return firstValueFrom(this.http.get<{ claude: boolean }>(`${this.base}/capabilities`));
  }
}
