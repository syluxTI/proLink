export type MediaKind = 'IMAGE' | 'VIDEO';

export type MediaSource = 'UPLOAD' | 'AI';

export type GalleryUsage = 'AVATAR' | 'BACKGROUND' | 'HERO' | 'SLOT' | 'COVER' | 'TRAILER';

export const GALLERY_USAGES: readonly GalleryUsage[] = ['AVATAR', 'BACKGROUND', 'HERO', 'SLOT', 'COVER', 'TRAILER'];

export type GenerationStatus = 'PENDING' | 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELED';

export const ACTIVE_GENERATION_STATUSES: GenerationStatus[] = ['PENDING', 'QUEUED', 'PROCESSING'];

export function isActiveGeneration(status: GenerationStatus | null | undefined): boolean {
  return status !== null && status !== undefined && ACTIVE_GENERATION_STATUSES.includes(status);
}

export interface GalleryItem {
  id: string;
  kind: MediaKind;
  source: MediaSource;
  mimeType: string;
  bytes: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  createdAt: string;
  thumbnailUrl: string | null;
  originalName: string | null;
  url: string | null;
  status: GenerationStatus | null;
  generationId: string | null;
  usedIn: GalleryUsage[];
}

export interface GalleryPage {
  items: GalleryItem[];
  nextCursor: string | null;
}

export interface GenerationRequest {
  id: string;
  status: GenerationStatus;
  createdAt: string;
  kind: MediaKind | null;
  mediaId: string | null;
  mediaUrl: string | null;
  prompt: string | null;
  error: string | null;
}

export interface GenerationUsage {
  used: number;
  limit: number | null;
  remaining: number | null;
  label: string | null;
}

export interface GenerationFeed {
  items: GenerationRequest[];
  usage: GenerationUsage | null;
}
