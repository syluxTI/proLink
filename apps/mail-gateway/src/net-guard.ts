import { isIPv4, isIPv6 } from 'node:net';

const MAPPED_IPV4 = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;

function ipv4ToBytes(address: string): number[] | null {
  const parts = address.split('.');
  if (parts.length !== 4) return null;
  const bytes: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const value = Number(part);
    if (value > 255) return null;
    bytes.push(value);
  }
  return bytes;
}

function ipv6ToBytes(address: string): number[] | null {
  const zone = address.indexOf('%');
  const clean = zone === -1 ? address : address.slice(0, zone);
  const halves = clean.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  let hextets: string[];
  if (halves.length === 1) {
    if (head.length !== 8) return null;
    hextets = head;
  } else {
    const missing = 8 - head.length - tail.length;
    if (missing < 0) return null;
    hextets = [...head, ...Array.from({ length: missing }, () => '0'), ...tail];
  }
  const bytes: number[] = [];
  for (const hextet of hextets) {
    if (!/^[0-9a-f]{1,4}$/i.test(hextet)) return null;
    const value = Number.parseInt(hextet, 16);
    bytes.push((value >> 8) & 0xff, value & 0xff);
  }
  return bytes;
}

function isPrivateIpv4(bytes: number[]): boolean {
  const [a = 0, b = 0] = bytes;
  if (a === 127) return true;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 169 && b === 254) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export function isPrivateRemote(address: string | undefined | null): boolean {
  if (!address) return false;
  const candidate = address.trim();
  if (!candidate) return false;

  const mapped = MAPPED_IPV4.exec(candidate);
  if (mapped?.[1]) {
    const bytes = ipv4ToBytes(mapped[1]);
    return bytes ? isPrivateIpv4(bytes) : false;
  }

  if (isIPv4(candidate)) {
    const bytes = ipv4ToBytes(candidate);
    return bytes ? isPrivateIpv4(bytes) : false;
  }

  if (isIPv6(candidate)) {
    const bytes = ipv6ToBytes(candidate);
    if (!bytes) return false;
    const first = bytes[0] ?? 0;
    const second = bytes[1] ?? 0;
    if (bytes.every((byte, index) => (index === 15 ? byte === 1 : byte === 0))) return true;
    if ((first & 0xfe) === 0xfc) return true;
    if (first === 0xfe && (second & 0xc0) === 0x80) return true;
    return false;
  }

  return false;
}
