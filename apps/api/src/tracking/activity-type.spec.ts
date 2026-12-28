import { describe, expect, it } from 'vitest';
import { activityLabel, activityType, routePattern } from './activity-type.js';

describe('activity type', () => {
  it('drops the prefix, the query string and the identifiers from the path', () => {
    expect(routePattern('/api/me/links/3f2b8c1e-9a4d-4c6b-8e21-5d7f0a9b1c2d?x=1', 'api')).toBe('/me/links/:id');
    expect(routePattern('/api/me/profile/', 'api')).toBe('/me/profile');
  });

  it('names the known actions in plain words', () => {
    expect(activityLabel(activityType('delete', '/me/links/:id'))).toBe('Removeu uma rede');
    expect(activityLabel('auth.login')).toBe('Entrou na conta');
  });

  it('falls back to the raw type for routes it does not know', () => {
    expect(activityLabel('POST /something/new')).toBe('POST /something/new');
  });
});
