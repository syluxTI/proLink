export interface VerifiedIdentity {
  provider: 'GOOGLE';
  providerUserId: string;
  email: string;
  emailVerified: boolean;
  name?: string;
  avatarUrl?: string;
}

export interface IdentityVerifier {
  verify(idToken: string, nonce?: string): Promise<VerifiedIdentity>;
}
