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

export function payerNameScore(declared: string, observed: string): number {
  const a = payerTokens(declared);
  const b = payerTokens(observed);
  if (a.length === 0 || b.length === 0) return 0;
  if (a[0] !== b[0] || a[a.length - 1] !== b[b.length - 1]) return 0;

  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  const covered = shorter.filter((token) => longer.includes(token)).length;

  return Number(((covered / shorter.length) * 0.8 + (shorter.length / longer.length) * 0.2).toFixed(4));
}
