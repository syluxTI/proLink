import { Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
import { APP_ENV } from '../../config/config.module.js';
import type { AppEnv } from '../../config/env.js';
import type { IdentityVerifier, VerifiedIdentity } from './identity.types.js';

@Injectable()
export class GoogleVerifier implements IdentityVerifier {
  private readonly client: OAuth2Client | null;

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {
    this.client = env.googleClientId ? new OAuth2Client(env.googleClientId) : null;
  }

  get enabled(): boolean {
    return this.client !== null;
  }

  async verify(idToken: string, nonce?: string): Promise<VerifiedIdentity> {
    if (!this.client || !this.env.googleClientId) {
      throw new ServiceUnavailableException('Google sign-in is not configured');
    }
    let payload;
    try {
      const ticket = await this.client.verifyIdToken({ idToken, audience: this.env.googleClientId });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('Google token could not be verified');
    }
    if (!payload || !payload.sub || !payload.email) {
      throw new UnauthorizedException('Google token is missing required claims');
    }
    if (payload.iss !== 'accounts.google.com' && payload.iss !== 'https://accounts.google.com') {
      throw new UnauthorizedException('Google token issuer is not trusted');
    }
    if (nonce && payload.nonce !== nonce) {
      throw new UnauthorizedException('Google token nonce mismatch');
    }
    return {
      provider: 'GOOGLE',
      providerUserId: payload.sub,
      email: payload.email.toLowerCase(),
      emailVerified: payload.email_verified === true,
      name: payload.name ?? undefined,
      avatarUrl: payload.picture ?? undefined,
    };
  }
}
