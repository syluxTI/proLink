const PARTICLES = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'del', 'di', 'du', 'van', 'von', 'la', 'le']);

export function normalizePayerName(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function payerTokens(raw: string): string[] {
  return normalizePayerName(raw)
    .split(' ')
    .filter((token) => token.length > 1 && !PARTICLES.has(token));
}

export function payerKey(raw: string): string {
  return payerTokens(raw).join(' ');
}
