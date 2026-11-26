import { Inject, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { APP_ENV } from '../../config/config.module.js';
import type { AppEnv } from '../../config/env.js';
import type { IdentityVerifier, VerifiedIdentity } from './identity.types.js';
import { sha256 } from '../../common/utils/crypto.js';

const APPLE_ISSUER = 'https://appleid.apple.com';
const APPLE_JWKS_URL = new URL('https://appleid.apple.com/auth/keys');

interface ApplePayload extends JWTPayload {
  email?: string;
  email_verified?: boolean | 'true' | 'false';
  is_private_email?: boolean | 'true' | 'false';
  nonce?: string;
  nonce_supported?: boolean;
}

@Injectable()
export class AppleVerifier implements IdentityVerifier {
  private readonly jwks = createRemoteJWKSet(APPLE_JWKS_URL, { cooldownDuration: 30_000, cacheMaxAge: 600_000 });

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  get enabled(): boolean {
    return Boolean(this.env.appleClientId);
  }

  async verify(idToken: string, nonce?: string, fallbackName?: string): Promise<VerifiedIdentity> {
    if (!this.env.appleClientId) {
      throw new ServiceUnavailableException('Apple sign-in is not configured');
    }
    let payload: ApplePayload;
    try {
      const result = await jwtVerify<ApplePayload>(idToken, this.jwks, {
        issuer: APPLE_ISSUER,
        audience: this.env.appleClientId,
        algorithms: ['RS256'],
        maxTokenAge: '10m',
      });
      payload = result.payload;
    } catch {
      throw new UnauthorizedException('Apple token could not be verified');
    }
    if (!payload.sub || !payload.email) {
      throw new UnauthorizedException('Apple token is missing required claims');
    }
    if (nonce && payload.nonce !== nonce && payload.nonce !== sha256(nonce)) {
      throw new UnauthorizedException('Apple token nonce mismatch');
    }
    const verified = payload.email_verified === true || payload.email_verified === 'true';
    return {
      provider: 'APPLE',
      providerUserId: payload.sub,
      email: payload.email.toLowerCase(),
      emailVerified: verified,
      name: fallbackName,
    };
  }
}
