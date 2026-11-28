import { describe, expect, it } from 'vitest';
import { buildPixCode, crc16, sanitizeTxid } from './pix-brcode.js';

const BANK_PAYLOAD =
  '00020126580014BR.GOV.BCB.PIX0136b744f807-8a14-415b-a534-d8cd3d3b3975520400005303986540527.005802BR592568.946.553 LUIS HENRIQUE 6009SAO PAULO61080540900062250521HyU6wyaGWhIys0L6prrhr63041742';

const RECEIVER = {
  key: 'b744f807-8a14-415b-a534-d8cd3d3b3975',
  receiverName: '68.946.553 LUIS HENRIQUE DA SILVA GOMES',
  city: 'SAO PAULO',
  postalCode: '05409000',
};

describe('crc16', () => {
  it('reproduces the checksum of the payload issued by the bank', () => {
    expect(crc16(BANK_PAYLOAD.slice(0, -4))).toBe('1742');
  });
});

describe('sanitizeTxid', () => {
  it('drops characters the Pix spec does not allow', () => {
    expect(sanitizeTxid('LG-7F3K2Q')).toBe('LG7F3K2Q');
  });

  it('caps the length at 25', () => {
    expect(sanitizeTxid('A'.repeat(40))).toHaveLength(25);
  });

  it('falls back to *** when nothing survives', () => {
    expect(sanitizeTxid('---')).toBe('***');
  });
});

describe('buildPixCode', () => {
  it('reproduces byte for byte the code the bank generated', () => {
    expect(buildPixCode({ ...RECEIVER, amountCents: 2700, txid: 'HyU6wyaGWhIys0L6prrhr' })).toBe(BANK_PAYLOAD);
  });

  it('carries the annual price instead of the monthly one', () => {
    const code = buildPixCode({ ...RECEIVER, amountCents: 27000, txid: 'LGABCDEF' });
    expect(code).toContain('5406270.00');
    expect(code).not.toContain('540527.00');
  });

  it('embeds the order reference as the txid', () => {
    expect(buildPixCode({ ...RECEIVER, amountCents: 2700, txid: 'LG-ABCDEF' })).toContain('62120508LGABCDEF');
  });

  it('closes with a checksum that validates', () => {
    const code = buildPixCode({ ...RECEIVER, amountCents: 2700, txid: 'LGABCDEF' });
    expect(crc16(code.slice(0, -4))).toBe(code.slice(-4));
  });

  it('strips accents from the receiver name', () => {
    const code = buildPixCode({ ...RECEIVER, receiverName: 'José Antônio', amountCents: 100, txid: 'X1' });
    expect(code).toContain('5912JOSE ANTONIO');
  });

  it('omits the postal code when it is not configured', () => {
    const code = buildPixCode({ key: RECEIVER.key, receiverName: 'SYLUX', city: 'SAO PAULO', amountCents: 100, txid: 'X1' });
    expect(code).not.toContain('6108');
  });
});
