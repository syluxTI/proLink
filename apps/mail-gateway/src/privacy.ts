import { createHash } from 'node:crypto';

export function fingerprint(value: string): string {
  return createHash('sha256').update(value.trim().toLowerCase()).digest('hex').slice(0, 12);
}

export function domainOf(address: string): string {
  const at = address.lastIndexOf('@');
  return at === -1 ? 'unknown' : address.slice(at + 1).toLowerCase();
}

export function domainsOf(addresses: string[]): string[] {
  return [...new Set(addresses.map(domainOf))];
}
