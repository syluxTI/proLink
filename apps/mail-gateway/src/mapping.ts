import type { AddressObject, Attachment, ParsedMail } from 'mailparser';
import { singleLine } from './brevo-classify.js';
import type { BrevoAddress, BrevoAttachment, BrevoPayload } from './brevo-types.js';

export class MappingError extends Error {
  constructor(
    message: string,
    readonly reason: string,
  ) {
    super(message);
    this.name = 'MappingError';
  }
}

export interface Envelope {
  mailFrom: string;
  rcptTo: string[];
}

export interface MappingOptions {
  defaultTags: string[];
  maxHeaders?: number;
  maxTags?: number;
}

const FORWARDED_HEADERS = new Set(['in-reply-to', 'references']);
const TAG_HEADER = 'x-brevo-tags';
const BLOCKED_HEADERS = new Set([TAG_HEADER, 'x-mailin-custom']);

function flatten(field: AddressObject | AddressObject[] | undefined): BrevoAddress[] {
  if (!field) return [];
  const groups = Array.isArray(field) ? field : [field];
  const output: BrevoAddress[] = [];
  for (const group of groups) {
    for (const entry of group.value ?? []) {
      const email = entry.address?.trim();
      if (!email) continue;
      const name = entry.name?.trim();
      output.push(name ? { email, name: singleLine(name, 70) } : { email });
    }
  }
  return output;
}

function dedupe(addresses: BrevoAddress[], taken: Set<string> = new Set()): BrevoAddress[] {
  const output: BrevoAddress[] = [];
  for (const address of addresses) {
    const key = address.email.toLowerCase();
    if (taken.has(key)) continue;
    taken.add(key);
    output.push(address);
  }
  return output;
}

function toAttachment(attachment: Attachment, index: number): BrevoAttachment {
  const content = Buffer.isBuffer(attachment.content)
    ? attachment.content
    : Buffer.from(attachment.content as unknown as ArrayBuffer);
  const fallback = `attachment-${index + 1}`;
  const name = attachment.filename?.trim() || fallback;
  return { name: singleLine(name, 120), content: content.toString('base64') };
}

function headerLines(parsed: ParsedMail): Array<{ key: string; value: string }> {
  const lines = parsed.headerLines ?? [];
  const output: Array<{ key: string; value: string }> = [];
  for (const line of lines) {
    const raw = line.line ?? '';
    const separator = raw.indexOf(':');
    if (separator === -1) continue;
    output.push({ key: line.key.toLowerCase(), value: raw.slice(separator + 1).trim() });
  }
  return output;
}

function collectHeaders(parsed: ParsedMail, limit: number): Record<string, string> | undefined {
  const output: Record<string, string> = {};
  let count = 0;
  for (const { key, value } of headerLines(parsed)) {
    if (count >= limit) break;
    if (BLOCKED_HEADERS.has(key)) continue;
    const forwardable = key.startsWith('x-') || FORWARDED_HEADERS.has(key);
    if (!forwardable || !value) continue;
    const canonical = key.replace(/(^|-)([a-z])/g, (_match, prefix: string, letter: string) => prefix + letter.toUpperCase());
    if (output[canonical]) continue;
    output[canonical] = singleLine(value, 512);
    count += 1;
  }
  return count > 0 ? output : undefined;
}

function collectTags(parsed: ParsedMail, options: MappingOptions): string[] | undefined {
  const limit = options.maxTags ?? 10;
  const fromHeader = headerLines(parsed)
    .filter(({ key }) => key === TAG_HEADER)
    .flatMap(({ value }) => value.split(','));
  const tags = [...options.defaultTags, ...fromHeader]
    .map((tag) => singleLine(tag, 60))
    .filter((tag) => tag.length > 0);
  const unique = [...new Set(tags)].slice(0, limit);
  return unique.length > 0 ? unique : undefined;
}

export function buildBrevoPayload(
  parsed: ParsedMail,
  envelope: Envelope,
  options: MappingOptions,
): BrevoPayload {
  const headerFrom = flatten(parsed.from)[0];
  const senderEmail = headerFrom?.email ?? envelope.mailFrom;
  if (!senderEmail) {
    throw new MappingError('Message has no usable sender address', 'missing_sender');
  }

  const taken = new Set<string>();
  const headerTo = dedupe(flatten(parsed.to), taken);
  const to = headerTo.length > 0 ? headerTo : dedupe(envelope.rcptTo.map((email) => ({ email })), taken);
  const cc = dedupe(flatten(parsed.cc), taken);
  const headerBcc = dedupe(flatten(parsed.bcc), taken);
  const envelopeBcc = dedupe(
    envelope.rcptTo.filter((email) => !taken.has(email.toLowerCase())).map((email) => ({ email })),
    taken,
  );
  const bcc = [...headerBcc, ...envelopeBcc];

  if (to.length === 0) {
    throw new MappingError('Message has no recipients', 'missing_recipients');
  }

  const html = typeof parsed.html === 'string' && parsed.html.trim() ? parsed.html : undefined;
  const textBody = typeof parsed.text === 'string' && parsed.text.trim() ? parsed.text : undefined;
  if (!html && !textBody) {
    throw new MappingError('Message has neither an HTML nor a text body', 'missing_body');
  }

  const replyTo = flatten(parsed.replyTo)[0];
  const attachments = (parsed.attachments ?? []).map(toAttachment);
  const headers = collectHeaders(parsed, options.maxHeaders ?? 10);
  const tags = collectTags(parsed, options);

  return {
    sender: headerFrom?.name ? { email: senderEmail, name: headerFrom.name } : { email: senderEmail },
    to,
    ...(cc.length > 0 ? { cc } : {}),
    ...(bcc.length > 0 ? { bcc } : {}),
    ...(replyTo ? { replyTo } : {}),
    subject: parsed.subject ? singleLine(parsed.subject, 255) : '',
    ...(html ? { htmlContent: html } : {}),
    ...(textBody ? { textContent: textBody } : {}),
    ...(attachments.length > 0 ? { attachment: attachments } : {}),
    ...(headers ? { headers } : {}),
    ...(tags ? { tags } : {}),
  };
}
