import { describe, expect, it } from 'vitest';
import {
  AD_AUTHORIZATION_CONSENTS,
  AD_AUTHORIZATION_TERM,
  AD_AUTHORIZATION_TERMS,
  AD_AUTHORIZATION_VERSION,
  AD_AUTHORIZATION_VERSIONS,
  authorizationAccepted,
  authorizationComplete,
  authorizationConsents,
  authorizationTerm,
  missingAuthorizationConsents,
} from './authorization.js';

const ACCEPTED = new Date('2026-12-20T09:00:00Z');

function state(overrides: Record<string, unknown> = {}) {
  return {
    authorizedAt: ACCEPTED,
    authorizationVersion: 'v3',
    policyAcceptedAt: ACCEPTED,
    imageRightsAcceptedAt: ACCEPTED,
    spendAuthorizedAt: ACCEPTED,
    ...overrides,
  } as {
    authorizedAt: Date | null;
    authorizationVersion: string | null;
    policyAcceptedAt: Date | null;
    imageRightsAcceptedAt: Date | null;
    spendAuthorizedAt: Date | null;
  };
}

describe('ad authorization term', () => {
  it('runs on v3 and still accepts v1 and v2 for the old campaigns', () => {
    expect(AD_AUTHORIZATION_VERSION).toBe('v3');
    expect(AD_AUTHORIZATION_VERSIONS).toEqual(['v1', 'v2', 'v3']);
    expect(authorizationTerm('v1')).not.toBeNull();
    expect(authorizationTerm('v2')).not.toBeNull();
    expect(authorizationTerm('v4')).toBeNull();
  });

  it('splits v3 into the three legally distinct consents', () => {
    expect(AD_AUTHORIZATION_TERM.version).toBe('v3');
    expect(AD_AUTHORIZATION_TERM.clauses.map((clause) => clause.key)).toEqual([...AD_AUTHORIZATION_CONSENTS]);
    expect(AD_AUTHORIZATION_TERMS.v1.clauses).toHaveLength(1);
    for (const clause of AD_AUTHORIZATION_TERM.clauses) {
      expect(clause.title.length).toBeGreaterThan(0);
      expect(clause.text.length).toBeGreaterThan(80);
    }
  });

  it('treats a campaign signed on v1 as authorized but not complete', () => {
    const legacy = state({ authorizationVersion: 'v1', policyAcceptedAt: null, imageRightsAcceptedAt: null, spendAuthorizedAt: null });

    expect(authorizationAccepted(legacy)).toBe(true);
    expect(authorizationComplete(legacy)).toBe(false);
    expect(missingAuthorizationConsents(legacy)).toEqual(['serving', 'imageRights', 'spend']);
  });

  it('refuses a version that is not published', () => {
    expect(authorizationAccepted(state({ authorizationVersion: 'v0' }))).toBe(false);
    expect(authorizationAccepted(state({ authorizedAt: null }))).toBe(false);
  });

  it('reports the three consents of the current version one by one', () => {
    expect(authorizationComplete(state())).toBe(true);
    expect(authorizationConsents(state({ imageRightsAcceptedAt: null }))).toEqual({ serving: true, imageRights: false, spend: true });
    expect(missingAuthorizationConsents(state({ spendAuthorizedAt: null }))).toEqual(['spend']);
  });
});
