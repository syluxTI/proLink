import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './api.config';
import type { CreateLinkPayload, LayoutItem, Link, Platform, UpdateLinkPayload } from './api.types';

export type LinkCheckStatus = 'FOUND' | 'NOT_FOUND' | 'UNREACHABLE' | 'SUSPICIOUS';

export type LinkCheckState = 'idle' | 'checking' | 'ok' | 'bad' | 'blocked' | 'suspicious';

export const LINK_CHECK_DELAY_MS = 650;

export function linkCheckState(status: LinkCheckStatus, exists: boolean): LinkCheckState {
  if (status === 'SUSPICIOUS') return 'suspicious';
  if (exists) return 'ok';
  return status === 'UNREACHABLE' ? 'blocked' : 'bad';
}

export interface LinkCheck {
  exists: boolean;
  status: LinkCheckStatus;
  threat: string | null;
  url: string | null;
  handle: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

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

  check(platform: Platform, input: { handle?: string; url?: string }): Promise<LinkCheck> {
    return firstValueFrom(this.http.post<LinkCheck>(`${this.base}/check`, { platform, ...input }));
  }

  capabilities(): Promise<{ claude: boolean }> {
    return firstValueFrom(this.http.get<{ claude: boolean }>(`${this.base}/capabilities`));
  }
}
