import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './api.config';

export type UploadKind = 'avatar' | 'background' | 'cover';

export interface UploadResult {
  url: string;
  type: 'IMAGE' | 'VIDEO';
  width: number | null;
  height: number | null;
  bytes: number;
  durationSeconds: number | null;
}

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
export const MAX_VIDEO_SECONDS = 10;

@Injectable({ providedIn: 'root' })
export class UploadsService {
  private readonly http = inject(HttpClient);
  private readonly base = `${inject(API_URL)}/me/uploads`;

  upload(kind: UploadKind, file: File): Promise<UploadResult> {
    const body = new FormData();
    body.append('file', file, file.name);
    return firstValueFrom(this.http.post<UploadResult>(`${this.base}?kind=${kind}`, body));
  }
}
