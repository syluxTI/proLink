import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, generateTotpSecret, matchTotp, otpauthUri, totpCode, totpStep } from './hub-totp.js';

const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890'));

describe('hub TOTP', () => {
  it('encodes and decodes base32 without losing bytes', () => {
    expect(RFC_SECRET).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(base32Decode('gezd gnbv-GY3TQOJQ').toString()).toBe('1234567890');
    expect(base32Decode(base32Encode(Buffer.from([0, 255, 17, 3, 200]))).equals(Buffer.from([0, 255, 17, 3, 200]))).toBe(true);
    expect(() => base32Decode('01189')).toThrow('Invalid base32');
  });

  it('matches the RFC 6238 reference codes', () => {
    expect(totpCode(RFC_SECRET, totpStep(59_000))).toBe('287082');
    expect(totpCode(RFC_SECRET, totpStep(1_111_111_109_000))).toBe('081804');
    expect(totpCode(RFC_SECRET, totpStep(1_234_567_890_000))).toBe('005924');
  });

  it('accepts one step of clock drift and nothing further', () => {
    const now = 1_700_000_000_000;
    const step = totpStep(now);
    expect(matchTotp(RFC_SECRET, totpCode(RFC_SECRET, step), now)).toBe(step);
    expect(matchTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 1), now)).toBe(step - 1);
    expect(matchTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 1), now)).toBe(step + 1);
    expect(matchTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 2), now)).toBeNull();
    expect(matchTotp(RFC_SECRET, '12345', now)).toBeNull();
  });

  it('generates a 160-bit secret and an otpauth address authenticators read', () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(otpauthUri(secret, 'admin@sylux.test', 'Sylux Hub')).toBe(
      `otpauth://totp/Sylux%20Hub:admin%40sylux.test?secret=${secret}&issuer=Sylux%20Hub&algorithm=SHA1&digits=6&period=30`,
    );
  });
});
