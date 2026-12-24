export const SANS =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Helvetica,Arial,sans-serif";
export const MONO = "ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,'Liberation Mono',monospace";

export const LIGHT = {
  page: '#e7e4da',
  card: '#f0eee6',
  t1: '#0d0d0c',
  t2: '#63625f',
  t3: '#a3a29c',
  line: '#d5d3cc',
  footText: '#9d9b94',
  footLine: '#cdcac1',
  btnBg: '#0d0d0c',
  btnText: '#f0eee6',
} as const;

export const DARK = {
  page: '#070708',
  card: '#0d0d0c',
  t1: '#f0eee6',
  t2: '#9a9993',
  t3: '#51504d',
  line: '#2b2a28',
  footText: '#4d4c4b',
  footLine: '#252525',
  btnBg: '#f0eee6',
  btnText: '#070708',
} as const;

export const OK = '#1c7f4e';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeUrl(value: string): string {
  const trimmed = value.trim();
  return /^https?:\/\//i.test(trimmed) ? escapeHtml(trimmed) : '#';
}

export function maskDocument(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.includes('*')) return trimmed;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 11) return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
  if (digits.length === 14) {
    return `**.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-**`;
  }
  if (digits.length > 4) return `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
  return '*'.repeat(digits.length);
}

export function eyebrow(text: string, options: { dot?: boolean } = {}): string {
  const dot = options.dot
    ? `<span style="display:inline-block;width:6px;height:6px;background:${OK};border-radius:3px;font-size:1px;line-height:6px;vertical-align:middle;margin-right:5px;">&nbsp;</span>&nbsp;&nbsp;`
    : '';
  return `${dot}<span class="lg-t3" style="font-family:${MONO};font-size:10px;line-height:16px;letter-spacing:0.26em;text-transform:uppercase;color:${LIGHT.t3};">${escapeHtml(text)}</span>`;
}

export function strong(text: string): string {
  return `<strong class="lg-t1" style="font-weight:600;color:${LIGHT.t1};">${escapeHtml(text)}</strong>`;
}

export function headingRow(html: string): string {
  return `<tr><td class="lg-t1 lg-h" style="font-family:${SANS};font-size:30px;line-height:33px;font-weight:300;letter-spacing:-0.03em;color:${LIGHT.t1};">${html}</td></tr>`;
}

export function leadRow(html: string): string {
  return `<tr><td class="lg-t2" style="font-family:${SANS};font-size:15px;line-height:25px;font-weight:400;color:${LIGHT.t2};">${html}</td></tr>`;
}

export function eyebrowRow(text: string, options: { dot?: boolean } = {}): string {
  return `<tr><td style="font-size:1px;line-height:16px;">${eyebrow(text, options)}</td></tr>`;
}

export function amountRow(value: string): string {
  return `<tr><td class="lg-t1 lg-amount" style="font-family:${SANS};font-size:28px;line-height:32px;font-weight:300;letter-spacing:-0.03em;color:${LIGHT.t1};">${escapeHtml(value)}</td></tr>`;
}

export function spacerRow(height: number): string {
  return `<tr><td style="height:${height}px;line-height:${height}px;font-size:1px;">&nbsp;</td></tr>`;
}

export function ctaRow(label: string, url: string): string {
  const href = safeUrl(url);
  const text = escapeHtml(label);
  return `<tr><td style="font-size:1px;line-height:1px;">
<!--[if mso]>
<v:roundrect href="${href}" style="height:48px;v-text-anchor:middle;width:228px;" arcsize="50%" stroke="f" fillcolor="${LIGHT.btnBg}">
<w:anchorlock/><center style="color:${LIGHT.btnText};font-family:'Segoe UI',Arial,sans-serif;font-size:14px;font-weight:600;">${text}</center>
</v:roundrect>
<![endif]-->
<!--[if !mso]><!-->
<a class="lg-btn" href="${href}" style="display:inline-block;background:${LIGHT.btnBg};color:${LIGHT.btnText};font-family:${SANS};font-size:14px;line-height:20px;font-weight:600;letter-spacing:0.01em;text-decoration:none;padding:14px 32px;border-radius:999px;">${text}</a>
<!--<![endif]-->
</td></tr>`;
}

export function linkRow(label: string, href: string, text: string): string {
  return `<tr><td>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${eyebrowRow(label)}
<tr><td class="lg-t1" style="padding-top:5px;font-family:${SANS};font-size:14px;line-height:20px;color:${LIGHT.t1};"><a class="lg-t1" href="${safeUrl(href)}" style="color:${LIGHT.t1};text-decoration:underline;">${escapeHtml(text)}</a></td></tr>
</table>
</td></tr>`;
}

export interface DataRow {
  label: string;
  value: string;
  mono?: boolean;
}

export function dataTableRow(rows: DataRow[]): string {
  const inner = rows
    .map((item, index) => {
      const edge = index === rows.length - 1 ? '' : `border-bottom:1px solid ${LIGHT.line};`;
      const face = item.mono
        ? `font-family:${MONO};font-size:13px;letter-spacing:0.02em;`
        : `font-family:${SANS};font-size:14px;`;
      return `<tr class="lg-row">
<td valign="top" width="40%" style="padding:13px 12px 13px 0;${edge}">
<span class="lg-t2" style="font-family:${MONO};font-size:10px;line-height:18px;letter-spacing:0.2em;text-transform:uppercase;color:${LIGHT.t2};">${escapeHtml(item.label)}</span>
</td>
<td valign="top" align="right" class="lg-t1" style="padding:13px 0;${edge}${face}line-height:18px;color:${LIGHT.t1};">${escapeHtml(item.value)}</td>
</tr>`;
    })
    .join('\n');
  return `<tr><td>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
${inner}
</table>
</td></tr>`;
}

export interface StepItem {
  title: string;
  text: string;
}

export function stepsRow(items: StepItem[]): string {
  const inner = items
    .map((item, index) => {
      const edge = index === items.length - 1 ? '' : `border-bottom:1px solid ${LIGHT.line};`;
      const number = String(index + 1).padStart(2, '0');
      return `<tr class="lg-row">
<td valign="top" width="34" style="padding:14px 14px 14px 0;${edge}">
<span class="lg-t3" style="font-family:${MONO};font-size:11px;line-height:20px;letter-spacing:0.14em;color:${LIGHT.t3};">${number}</span>
</td>
<td valign="top" style="padding:14px 0;${edge}">
<span class="lg-t1" style="font-family:${SANS};font-size:14px;line-height:20px;font-weight:600;color:${LIGHT.t1};">${escapeHtml(item.title)}</span><br>
<span class="lg-t2" style="font-family:${SANS};font-size:13.5px;line-height:21px;color:${LIGHT.t2};">${escapeHtml(item.text)}</span>
</td>
</tr>`;
    })
    .join('\n');
  return `<tr><td>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
${inner}
</table>
</td></tr>`;
}

export function noteRow(html: string): string {
  return `<tr><td class="lg-t3" style="font-family:${SANS};font-size:12.5px;line-height:20px;color:${LIGHT.t3};">${html}</td></tr>`;
}

export function card(inner: string): string {
  return `<tr><td class="lg-card lg-pad" bgcolor="${LIGHT.card}" style="background:${LIGHT.card};border:1px solid ${LIGHT.line};border-radius:24px;padding:30px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${inner}
</table>
</td></tr>`;
}

export function wordmark(): string {
  const bar = (height: number): string =>
    `<td valign="bottom" style="padding-right:4px;font-size:1px;line-height:1px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td class="lg-mark" width="5" height="${height}" bgcolor="${LIGHT.t1}" style="width:5px;height:${height}px;background:${LIGHT.t1};font-size:1px;line-height:${height}px;">&nbsp;</td></tr></table></td>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr>
${bar(18)}${bar(12)}${bar(18)}
<td valign="bottom" style="padding-left:7px;">
<span class="lg-t1" style="font-family:${MONO};font-size:13px;line-height:18px;font-weight:600;letter-spacing:0.2em;text-transform:uppercase;color:${LIGHT.t1};">LoopGate</span>
</td>
</tr></table>`;
}

export interface MailDocument {
  title: string;
  preheader: string;
  kicker: string;
  sections: string[];
  footer: string[];
}

const DARK_STYLES = `@media (prefers-color-scheme: dark) {
  .lg-page { background:${DARK.page} !important; }
  .lg-card { background:${DARK.card} !important; border-color:${DARK.line} !important; }
  .lg-t1, a.lg-t1, .lg-t1 a, strong.lg-t1 { color:${DARK.t1} !important; }
  .lg-t2 { color:${DARK.t2} !important; }
  .lg-t3 { color:${DARK.t3} !important; }
  .lg-foot, .lg-foot a { color:${DARK.footText} !important; }
  .lg-rule { border-top-color:${DARK.footLine} !important; }
  .lg-row td { border-bottom-color:${DARK.line} !important; }
  .lg-btn { background:${DARK.btnBg} !important; color:${DARK.btnText} !important; }
  .lg-mark { background:${DARK.t1} !important; }
}
@media only screen and (max-width: 620px) {
  .lg-pad { padding:22px !important; }
  .lg-h { font-size:26px !important; line-height:29px !important; }
  .lg-amount { font-size:24px !important; line-height:28px !important; }
}`;

export function renderMailDocument(doc: MailDocument): string {
  const footer = doc.footer
    .map(
      (line) =>
        `<tr><td class="lg-foot" style="padding:0 2px 10px;font-family:${SANS};font-size:11.5px;line-height:18px;color:${LIGHT.footText};">${line}</td></tr>`,
    )
    .join('\n');

  return `<!doctype html>
<html lang="pt-BR" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="x-ua-compatible" content="ie=edge">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(doc.title)}</title>
<!--[if mso]>
<style>body,table,td,a,span,strong{font-family:'Segoe UI',Arial,sans-serif !important;}</style>
<![endif]-->
<style>
${DARK_STYLES}
</style>
</head>
<body class="lg-page" style="margin:0;padding:0;width:100%;background:${LIGHT.page};font-family:${SANS};-webkit-font-smoothing:antialiased;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(doc.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="lg-page" bgcolor="${LIGHT.page}" style="background:${LIGHT.page};">
<tr><td align="center" style="padding:36px 16px;">
<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">

<tr><td style="padding-bottom:26px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="bottom">${wordmark()}</td>
<td valign="bottom" align="right" style="font-size:1px;line-height:16px;">${eyebrow(doc.kicker)}</td>
</tr></table>
</td></tr>

${doc.sections.join('\n')}

${spacerRow(30)}
<tr><td class="lg-rule" height="1" style="height:1px;font-size:1px;line-height:1px;border-top:1px solid ${LIGHT.footLine};">&nbsp;</td></tr>
${spacerRow(22)}
${footer}

</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
}
