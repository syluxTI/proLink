export type ParsedPaymentKind = 'CREDIT' | 'DEBIT' | 'UNKNOWN';

export interface ParsedPayment {
  kind: ParsedPaymentKind;
  amountCents: number | null;
  payerName: string | null;
  payerDocument: string | null;
  excerpt: string;
}

const CREDIT_HINTS = [
  /transfer[eê]ncia\s+recebida/i,
  /valor\s+recebido/i,
  /voc[eê]\s+recebeu\s+(?:uma\s+)?transfer[eê]ncia/i,
  /pix\s+recebido/i,
  /dep[oó]sito\s+recebido/i,
];

const DEBIT_HINTS = [
  /transfer[eê]ncia\s+realizada/i,
  /transfer[eê]ncia\s+enviada/i,
  /valor\s+enviado/i,
  /pix\s+enviado/i,
  /voc[eê]\s+(?:enviou|pagou|transferiu)/i,
  /\bpagamento\s+(?:efetuado|realizado)\b/i,
  /\bcompra\s+(?:aprovada|no\s+cr[eé]dito|no\s+d[eé]bito)\b/i,
  /\bfatura\b/i,
  /\bboleto\b/i,
  /\bdebitad[oa]\b/i,
];

const NAME_WORD = String.raw`[A-ZÀ-Ý][\p{L}'.-]+`;
const PARTICLE = String.raw`(?:d[aeiou]s?|e|del|di|du|van|von|la|le)`;
const NAME_RUN = `${NAME_WORD}(?:[ \\t]+(?:${PARTICLE}[ \\t]+)?${NAME_WORD}){1,6}`;

const NAME_PATTERNS: RegExp[] = [
  new RegExp(String.raw`voc[eê]\s+recebeu\s+(?:uma\s+)?transfer[eê]ncia\s+de\s+(${NAME_RUN})`, 'iu'),
  new RegExp(String.raw`transfer[eê]ncia\s+recebida\s+de\s+(${NAME_RUN})`, 'iu'),
  new RegExp(
    String.raw`(?:quem\s+(?:te\s+)?(?:enviou|pagou)|pagador|remetente|origem|enviad[oa]\s+por|nome\s+do\s+pagador)\s*[:-]?\s*(${NAME_RUN})`,
    'iu',
  ),
  new RegExp(String.raw`\bde\s+(${NAME_RUN})`, 'u'),
];

const DOCUMENT_PATTERN =
  /\d{3}\.\s?\d{3}\.\s?\d{3}-\d{2}|\*{3}\.?\d{3}\.?\d{3}-?\*{2}|\d{3}\.\*{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/;

const NAME_STOPWORDS =
  /^(?:nubank|nu\s+pagamentos|nu\s+empresas|voc[eê]|pix|transfer[eê]ncia|sua\s+conta|conta|reais|hoje|ontem|valor|chave|equipe|ol[áa])\b/i;

export function htmlToText(input: string): string {
  return input
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|td|h[1-6]|li)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&zwnj;|&zwj;|&shy;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&[a-z]{2,10};/gi, ' ')
    .replace(/[​-‍﻿]/g, '')
    .replace(/[ \t ]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function readMoney(raw: string): number | null {
  const digits = raw.replace(/\./g, '').replace(',', '');
  const cents = Number.parseInt(raw.includes(',') ? digits : `${digits}00`, 10);
  return Number.isFinite(cents) && cents > 0 ? cents : null;
}

export function parseAmountCents(text: string, kind: ParsedPaymentKind = 'UNKNOWN'): number | null {
  if (kind === 'CREDIT') {
    const anchored = /valor\s+recebido[\s\S]{0,60}?R\$\s*([\d.]{1,12},\d{2})/i.exec(text);
    if (anchored) return readMoney(anchored[1]);
  }
  const match = /R\$\s*([\d.]{1,12},\d{2})/.exec(text) ?? /R\$\s*(\d{1,9})(?![\d.,])/.exec(text);
  return match ? readMoney(match[1]) : null;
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
    .replace(/\s+/g, ' ')
    .replace(/[.\s]+$/, '')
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
  const kind = detectKind(text);
  return {
    kind,
    amountCents: parseAmountCents(text, kind),
    payerName: kind === 'DEBIT' ? null : parsePayerName(text),
    payerDocument: DOCUMENT_PATTERN.exec(text)?.[0] ?? null,
    excerpt: text.slice(0, 400),
  };
}
