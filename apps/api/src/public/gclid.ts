export const GCLID_MAX_LENGTH = 512;

export function normalizeGclid(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (value.length === 0 || value.length > GCLID_MAX_LENGTH) return null;
  if (/\s/.test(value)) return null;
  return value;
}
