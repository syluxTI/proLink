import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './api.config';
import {
  GALLERY_USAGES,
  type GalleryUsage,
  type GalleryItem,
  type GalleryPage,
  type GenerationFeed,
  type GenerationRequest,
  type GenerationStatus,
  type GenerationUsage,
  type MediaKind,
  type MediaSource,
  type TrailerAsset,
  type TrailerAssetPage,
} from './gallery.types';

interface RawGalleryItem {
  id: string;
  kind: MediaKind;
  source: MediaSource;
  mimeType?: string | null;
  bytes?: number | null;
  width?: number | null;
  height?: number | null;
  durationMs?: number | null;
  createdAt: string;
  thumbnailUrl?: string | null;
  originalName?: string | null;
  url?: string | null;
  status?: GenerationStatus | null;
  generationStatus?: GenerationStatus | null;
  generationId?: string | null;
  usedIn?: string[] | null;
}

type RawGalleryPage = RawGalleryItem[] | { items?: RawGalleryItem[]; data?: RawGalleryItem[]; nextCursor?: string | null; cursor?: string | null };

type RawTrailerPage = TrailerAsset[] | { items?: TrailerAsset[]; nextCursor?: string | null };

interface RawGeneration {
  id: string;
  status: GenerationStatus;
  createdAt: string;
  kind?: MediaKind | null;
  mediaId?: string | null;
  prompt?: string | null;
  error?: string | null;
  asset?: { id: string; url?: string | null } | null;
}

interface RawUsage {
  used?: number | null;
  limit?: number | null;
  remaining?: number | null;
  label?: string | null;
}

type RawGenerations = RawGeneration[] | ({ items?: RawGeneration[]; data?: RawGeneration[]; generations?: RawGeneration[]; usage?: RawUsage | null } & RawUsage);

export interface RawDownload {
  mode?: string;
  url?: string | null;
  fileName?: string | null;
  expiresInSeconds?: number | null;
}

export function readUsages(raw: readonly string[] | null | undefined): GalleryUsage[] {
  if (!Array.isArray(raw)) return [];
  return GALLERY_USAGES.filter((usage) => raw.includes(usage));
}

function toItem(raw: RawGalleryItem): GalleryItem {
  return {
    id: raw.id,
    kind: raw.kind,
    source: raw.source,
    mimeType: raw.mimeType ?? '',
    bytes: raw.bytes ?? 0,
    width: raw.width ?? null,
    height: raw.height ?? null,
    durationMs: raw.durationMs ?? null,
    createdAt: raw.createdAt,
    thumbnailUrl: raw.thumbnailUrl ?? null,
    originalName: raw.originalName ?? null,
    url: raw.url ?? null,
    status: raw.generationStatus ?? raw.status ?? null,
    generationId: raw.generationId ?? null,
    usedIn: readUsages(raw.usedIn),
  };
}

function toGeneration(raw: RawGeneration): GenerationRequest {
  return {
    id: raw.id,
    status: raw.status,
    createdAt: raw.createdAt,
    kind: raw.kind ?? null,
    mediaId: raw.mediaId ?? raw.asset?.id ?? null,
    mediaUrl: raw.asset?.url ?? null,
    prompt: raw.prompt ?? null,
    error: raw.error ?? null,
  };
}

function toUsage(raw: RawUsage | null | undefined, items: readonly GenerationRequest[]): GenerationUsage | null {
  const used = typeof raw?.used === 'number' ? raw.used : null;
  const limit = typeof raw?.limit === 'number' ? raw.limit : null;
  const remaining = typeof raw?.remaining === 'number' ? raw.remaining : null;
  if (used === null && limit === null && remaining === null) {
    if (items.length === 0) return null;
    const consumed = items.filter((item) => item.status !== 'CANCELED' && item.status !== 'FAILED').length;
    return { used: consumed, limit: null, remaining: null, label: null };
  }
  const consumed = used ?? (limit !== null && remaining !== null ? Math.max(0, limit - remaining) : 0);
  return {
    used: consumed,
    limit,
    remaining: remaining ?? (limit === null ? null : Math.max(0, limit - consumed)),
    label: raw?.label ?? null,
  };
}

export function isJsonDownload(contentType: string): boolean {
  return contentType.toLowerCase().includes('json');
}

export function parseDownload(text: string): RawDownload | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as RawDownload) : null;
  } catch {
    return null;
  }
}

export function readDownloadUrl(payload: RawDownload | null, endpoint: string): string {
  return payload?.url?.trim() || endpoint;
}

@Injectable({ providedIn: 'root' })
export class GalleryService {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_URL);

  async list(kind: MediaKind, cursor: string | null = null): Promise<GalleryPage> {
    let params = new HttpParams().set('kind', kind);
    if (cursor) params = params.set('cursor', cursor);
    const payload = await firstValueFrom(this.http.get<RawGalleryPage>(`${this.base}/gallery`, { params }));
    const raw = Array.isArray(payload) ? payload : (payload.items ?? payload.data ?? []);
    const nextCursor = Array.isArray(payload) ? null : (payload.nextCursor ?? payload.cursor ?? null);
    return { items: raw.map(toItem), nextCursor };
  }

  async generationUsage(): Promise<GenerationUsage | null> {
    const raw = await firstValueFrom(this.http.get<RawUsage | null>(`${this.base}/generations/usage`));
    return toUsage(raw, []);
  }

  async trailers(cursor: string | null = null): Promise<TrailerAssetPage> {
    let params = new HttpParams();
    if (cursor) params = params.set('cursor', cursor);
    const payload = await firstValueFrom(this.http.get<RawTrailerPage>(`${this.base}/gallery/trailers`, { params }));
    const raw = Array.isArray(payload) ? payload : (payload.items ?? []);
    const nextCursor = Array.isArray(payload) ? null : (payload.nextCursor ?? null);
    return { items: raw.filter((item) => item.script !== null) as TrailerAsset[], nextCursor };
  }

  async applyTrailer(id: string): Promise<void> {
    await firstValueFrom(this.http.post<unknown>(`${this.base}/gallery/trailers/${encodeURIComponent(id)}/apply`, null));
  }

  async removeTrailer(id: string): Promise<void> {
    await firstValueFrom(this.http.delete<unknown>(`${this.base}/gallery/trailers/${encodeURIComponent(id)}`));
  }

  async generations(): Promise<GenerationFeed> {
    const payload = await firstValueFrom(this.http.get<RawGenerations>(`${this.base}/generations`));
    const raw = Array.isArray(payload) ? payload : (payload.items ?? payload.data ?? payload.generations ?? []);
    const items = raw.map(toGeneration);
    const usage = Array.isArray(payload) ? null : (payload.usage ?? payload);
    return { items, usage: toUsage(usage, items) };
  }

  downloadEndpoint(id: string): string {
    return `${this.base}/gallery/${encodeURIComponent(id)}/download`;
  }

  async download(id: string): Promise<string> {
    const endpoint = this.downloadEndpoint(id);
    const response = await firstValueFrom(this.http.get(endpoint, { observe: 'response', responseType: 'blob' }));
    const body = response.body;
    if (!body) return endpoint;
    const contentType = response.headers.get('content-type') ?? body.type ?? '';
    if (isJsonDownload(contentType)) {
      return readDownloadUrl(parseDownload(await body.text()), endpoint);
    }
    return URL.createObjectURL(body);
  }

  async remove(id: string): Promise<GalleryUsage[]> {
    const result = await firstValueFrom(
      this.http.delete<{ unlinked?: string[] | null } | null>(`${this.base}/gallery/${encodeURIComponent(id)}`),
    );
    return readUsages(result?.unlinked);
  }

  release(url: string | null | undefined): void {
    if (url && url.startsWith('blob:')) URL.revokeObjectURL(url);
  }
}
