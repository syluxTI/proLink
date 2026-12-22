export const AD_AUTHORIZATION_VERSION = 'v1';

export const AD_AUTHORIZATION_VERSIONS = ['v1'] as const;

export type AdAuthorizationVersion = (typeof AD_AUTHORIZATION_VERSIONS)[number];

export function authorizationAccepted(campaign: { authorizedAt: Date | null; authorizationVersion: string | null }): boolean {
  return campaign.authorizedAt !== null && campaign.authorizationVersion === AD_AUTHORIZATION_VERSION;
}
