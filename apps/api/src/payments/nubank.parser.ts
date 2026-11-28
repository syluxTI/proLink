export type ParsedPaymentKind = 'CREDIT' | 'DEBIT' | 'UNKNOWN';

export interface ParsedPayment {
  kind: ParsedPaymentKind;
  amountCents: number | null;
  payerName: string | null;
  payerDocument: string | null;
  excerpt: string;
}

const CREDIT_HINTS = [
  /\brecebeu\b/i,
  /\brecebid[oa]\b/i,
  /\bentrou\b/i,
  /\bcaiu\b/i,
  /pix\s+recebido/i,
  /transfer[eê]ncia\s+recebida/i,
];

const DEBIT_HINTS = [
  /voc[eê]\s+(?:enviou|pagou|transferiu)/i,
  /pix\s+enviado/i,
  /transfer[eê]ncia\s+enviada/i,
  /\benviad[oa]\s+(?:com\s+sucesso|para)\b/i,
  /\bpagamento\s+(?:efetuado|realizado)\b/i,
  /\bcompra\s+(?:aprovada|no\s+cr[eé]dito|no\s+d[eé]bito)\b/i,
  /\bfatura\b/i,
  /\bboleto\b/i,
  /\bdebitad[oa]\b/i,
];

const NAME_PATTERNS: RegExp[] = [
  /(?:quem\s+(?:te\s+)?(?:enviou|pagou)|pagador|remetente|origem|enviad[oa]\s+por|nome\s+do\s+pagador)\s*[:-]?\s*([^\n]{3,80})/i,
  /(?:voc[eê]\s+recebeu\s+(?:um\s+pix|uma\s+transfer[eê]ncia)?[^\n]{0,40}?\s)de\s+([^\n]{3,80})/i,
  /\bde\s+([A-ZÀ-Ý][\p{L}'`´^~.]+(?:\s+[\p{L}'`´^~.]+){1,5})/u,
];

const DOCUMENT_PATTERN =
  /\d{3}\.\s?\d{3}\.\s?\d{3}-\d{2}|\*{3}\.?\d{3}\.?\d{3}-?\*{2}|\d{3}\.\*{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/;

const NAME_STOPWORDS =
  /^(?:nubank|nu\s+pagamentos|voc[eê]|pix|transfer[eê]ncia|sua\s+conta|conta|reais|hoje|ontem|valor|chave)\b/i;

export function htmlToText(input: string): string {
  return input
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|td|h[1-6]|li)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/[ \t ]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

export function parseAmountCents(text: string): number | null {
  const match = /R\$\s*([\d.]{1,12},\d{2})/.exec(text) ?? /R\$\s*(\d{1,9})(?![\d.,])/.exec(text);
  if (!match) return null;
  const digits = match[1].replace(/\./g, '').replace(',', '');
  const cents = Number.parseInt(match[1].includes(',') ? digits : `${digits}00`, 10);
  return Number.isFinite(cents) && cents > 0 ? cents : null;
}

export function detectKind(text: string): ParsedPaymentKind {
  const debit = DEBIT_HINTS.some((pattern) => pattern.test(text));
  const credit = CREDIT_HINTS.some((pattern) => pattern.test(text));
  if (credit && !debit) return 'CREDIT';
  if (debit && !credit) return 'DEBIT';
  return 'UNKNOWN';
}

function cleanName(raw: string): string | null {
  const name = raw
    .replace(/\s*[-–—|(].*$/, '')
    .replace(/\b(?:cpf|cnpj)\b.*$/i, '')
    .replace(/[^\p{L}\s'`´^~.]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (name.length < 4 || name.length > 80) return null;
  if (NAME_STOPWORDS.test(name)) return null;
  const words = name.split(' ').filter((w) => w.length > 1);
  return words.length >= 2 ? words.join(' ') : null;
}

export function parsePayerName(text: string): string | null {
  for (const pattern of NAME_PATTERNS) {
    const match = pattern.exec(text);
    if (!match) continue;
    const name = cleanName(match[1]);
    if (name) return name;
  }
  return null;
}

export function parseNubankEmail(subject: string, body: string): ParsedPayment {
  const text = htmlToText(`${subject}\n${body}`);
  return {
    kind: detectKind(text),
    amountCents: parseAmountCents(text),
    payerName: parsePayerName(text),
    payerDocument: DOCUMENT_PATTERN.exec(text)?.[0] ?? null,
    excerpt: text.slice(0, 400),
  };
}
