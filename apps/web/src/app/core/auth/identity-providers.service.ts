import { Injectable } from '@angular/core';

interface GoogleCredentialResponse {
  credential: string;
}

interface GoogleAccountsId {
  initialize(config: Record<string, unknown>): void;
  renderButton(parent: HTMLElement, options: Record<string, unknown>): void;
  prompt(): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleAccountsId } };
  }
}

const GOOGLE_SCRIPT = 'https://accounts.google.com/gsi/client';

@Injectable({ providedIn: 'root' })
export class IdentityProvidersService {
  private readonly loaded = new Map<string, Promise<void>>();

  createNonce(): string {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  async renderGoogleButton(
    container: HTMLElement,
    clientId: string,
    nonce: string,
    onCredential: (idToken: string) => void,
  ): Promise<void> {
    await this.loadScript(GOOGLE_SCRIPT);
    const google = window.google;
    if (!google) throw new Error('Google Identity Services failed to load');
    google.accounts.id.initialize({
      client_id: clientId,
      nonce,
      callback: (response: GoogleCredentialResponse) => onCredential(response.credential),
      ux_mode: 'popup',
      auto_select: false,
      itp_support: true,
      use_fedcm_for_prompt: true,
    });
    container.replaceChildren();
    google.accounts.id.renderButton(container, {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      shape: 'pill',
      text: 'continue_with',
      logo_alignment: 'left',
      locale: 'pt-BR',
      width: Math.min(360, Math.max(200, container.clientWidth || 320)),
    });
  }

  private loadScript(src: string): Promise<void> {
    const existing = this.loaded.get(src);
    if (existing) return existing;
    const promise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        this.loaded.delete(src);
        reject(new Error(`Falha ao carregar ${src}`));
      };
      document.head.appendChild(script);
    });
    this.loaded.set(src, promise);
    return promise;
  }
}
