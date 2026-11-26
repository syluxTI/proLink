const BLOCKED_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1']);
const PRIVATE_IPV4 = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|127\.)/;

export function normalizeHttpUrl(input: string): string {
  const trimmed = input.trim();
  if (trimmed.length === 0 || trimmed.length > 2048) {
    throw new Error('URL must have between 1 and 2048 characters');
  }
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new Error('URL is not valid');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('Only http and https URLs are allowed');
  }
  if (url.username || url.password) {
    throw new Error('URLs with embedded credentials are not allowed');
  }
  const host = url.hostname.toLowerCase();
  if (!host || BLOCKED_HOSTS.has(host) || !host.includes('.') || PRIVATE_IPV4.test(host)) {
    throw new Error('URL host is not allowed');
  }
  return url.toString();
}

export function normalizeMailto(input: string): string {
  const email = input.trim().replace(/^mailto:/i, '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new Error('E-mail is not valid');
  }
  return `mailto:${email.toLowerCase()}`;
}
