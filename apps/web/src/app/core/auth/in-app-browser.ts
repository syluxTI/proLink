import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';

export interface InAppBrowser {
  id: string;
  name: string;
}

export type DevicePlatform = 'android' | 'ios' | 'other';

const SIGNATURES: { id: string; name: string; test: RegExp }[] = [
  { id: 'instagram', name: 'Instagram', test: /Instagram/i },
  { id: 'messenger', name: 'Messenger', test: /Messenger/i },
  { id: 'facebook', name: 'Facebook', test: /FBAN|FBAV|FB_IAB/i },
  { id: 'tiktok', name: 'TikTok', test: /BytedanceWebview|musical_ly|Bytedance/i },
  { id: 'linkedin', name: 'LinkedIn', test: /LinkedInApp/i },
  { id: 'x', name: 'X', test: /\bTwitter\b/i },
  { id: 'snapchat', name: 'Snapchat', test: /Snapchat/i },
  { id: 'pinterest', name: 'Pinterest', test: /Pinterest\/\d/i },
  { id: 'line', name: 'LINE', test: /\bLine\/\d/i },
  { id: 'whatsapp', name: 'WhatsApp', test: /WhatsApp/i },
  { id: 'kakao', name: 'KakaoTalk', test: /KAKAOTALK/i },
  { id: 'webview', name: 'app', test: /;\s*wv\)/i },
];

export function detectInAppBrowser(userAgent: string): InAppBrowser | null {
  if (!userAgent) return null;
  const match = SIGNATURES.find((signature) => signature.test.test(userAgent));
  return match ? { id: match.id, name: match.name } : null;
}

export function devicePlatform(userAgent: string): DevicePlatform {
  if (/Android/i.test(userAgent)) return 'android';
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios';
  return 'other';
}

export function escapeHatchUrl(href: string, platform: DevicePlatform): string | null {
  const url = new URL(href);
  if (platform === 'android') {
    const scheme = url.protocol.replace(':', '');
    const target = `${url.host}${url.pathname}${url.search}${url.hash}`;
    return `intent://${target}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url.toString())};end`;
  }
  if (platform === 'ios') return `x-safari-${url.toString()}`;
  return null;
}

@Injectable({ providedIn: 'root' })
export class InAppBrowserService {
  private readonly document = inject(DOCUMENT);
  private readonly view = this.document.defaultView;

  readonly detected = signal<InAppBrowser | null>(detectInAppBrowser(this.userAgent()));
  readonly blocked = computed(() => this.detected() !== null);
  readonly appName = computed(() => this.detected()?.name ?? 'app');
  readonly platform = computed<DevicePlatform>(() => devicePlatform(this.userAgent()));

  get href(): string {
    return this.view?.location.href ?? '';
  }

  openInDefaultBrowser(): void {
    const view = this.view;
    if (!view) return;
    const escape = escapeHatchUrl(view.location.href, this.platform());
    if (escape) {
      view.location.href = escape;
      return;
    }
    view.open(view.location.href, '_blank', 'noopener');
  }

  async copyLink(): Promise<boolean> {
    try {
      await this.view?.navigator.clipboard.writeText(this.href);
      return true;
    } catch {
      return false;
    }
  }

  private userAgent(): string {
    return this.view?.navigator.userAgent ?? '';
  }
}
