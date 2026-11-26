import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';

interface GoogleCredentialResponse {
  credential: string;
}

interface GoogleAccountsId {
  initialize(config: Record<string, unknown>): void;
  renderButton(parent: HTMLElement, options: Record<string, unknown>): void;
  prompt(): void;
}

interface AppleSignInResponse {
  authorization: { id_token: string; code: string; state?: string };
  user?: { name?: { firstName?: string; lastName?: string }; email?: string };
}

interface AppleAuth {
  init(config: Record<string, unknown>): void;
  signIn(): Promise<AppleSignInResponse>;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleAccountsId } };
    AppleID?: { auth: AppleAuth };
  }
}

const GOOGLE_SCRIPT = 'https://accounts.google.com/gsi/client';
const APPLE_SCRIPT = 'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/pt_BR/appleid.auth.js';

@Injectable({ providedIn: 'root' })
export class IdentityProvidersService {
  private readonly document = inject(DOCUMENT);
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
    if (!google) throw new Error('Google Identity Services não carregou');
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

  async signInWithApple(clientId: string, nonce: string): Promise<AppleSignInResponse> {
    await this.loadScript(APPLE_SCRIPT);
    const apple = window.AppleID;
    if (!apple) throw new Error('Sign in with Apple não carregou');
    apple.auth.init({
      clientId,
      scope: 'name email',
      redirectURI: `${this.document.location.origin}/entrar`,
      state: nonce.slice(0, 16),
      nonce,
      usePopup: true,
    });
    return apple.auth.signIn();
  }

  private loadScript(src: string): Promise<void> {
    const existing = this.loaded.get(src);
    if (existing) return existing;
    const promise = new Promise<void>((resolve, reject) => {
      const script = this.document.createElement('script');
      script.src = src;
      script.async = true;
      script.defer = true;
      script.crossOrigin = 'anonymous';
      script.onload = () => resolve();
      script.onerror = () => {
        this.loaded.delete(src);
        reject(new Error(`Falha ao carregar ${src}`));
      };
      this.document.head.appendChild(script);
    });
    this.loaded.set(src, promise);
    return promise;
  }
}
