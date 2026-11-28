export interface PixCodeInput {
  key: string;
  receiverName: string;
  city: string;
  amountCents: number;
  txid: string;
  postalCode?: string;
}

const GUI = 'BR.GOV.BCB.PIX';
const MAX_NAME = 25;
const MAX_CITY = 15;
const MAX_TXID = 25;

function tlv(id: string, value: string): string {
  return `${id}${String(value.length).padStart(2, '0')}${value}`;
}

function ascii(value: string, max: number): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7e]/g, '')
    .toUpperCase()
    .slice(0, max);
}

export function sanitizeTxid(value: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9]/g, '').slice(0, MAX_TXID);
  return cleaned.length > 0 ? cleaned : '***';
}

export function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i += 1) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function buildPixCode(input: PixCodeInput): string {
  const amount = (input.amountCents / 100).toFixed(2);
  const body = [
    tlv('00', '01'),
    tlv('26', tlv('00', GUI) + tlv('01', input.key)),
    tlv('52', '0000'),
    tlv('53', '986'),
    tlv('54', amount),
    tlv('58', 'BR'),
    tlv('59', ascii(input.receiverName, MAX_NAME)),
    tlv('60', ascii(input.city, MAX_CITY)),
    ...(input.postalCode ? [tlv('61', input.postalCode.replace(/\D/g, '').slice(0, 8))] : []),
    tlv('62', tlv('05', sanitizeTxid(input.txid))),
  ].join('');
  const withCrcTag = `${body}6304`;
  return `${withCrcTag}${crc16(withCrcTag)}`;
}
