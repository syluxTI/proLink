import { formatBrl } from '../../billing/plans.js';
import type { OutgoingMail } from '../mail.service.js';

export interface WelcomeMailData {
  to: string;
  firstName: string | null;
  planName: string;
  planPeriodLabel: string;
  amountCents: number;
  renewsAt: Date;
  pageUrl: string | null;
  dashboardUrl: string;
  receipt: {
    reference: string;
    payerName: string;
    bank: string;
    paidAt: Date;
    document: string | null;
  };
}

const INK = '#070708';
const INK_2 = '#0d0d0c';
const PAPER = '#f0eee6';
const BODY = 'rgba(240,238,230,0.62)';
const LABEL = 'rgba(240,238,230,0.3)';
const LINE = 'rgba(240,238,230,0.13)';
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif";

function longDate(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' }).format(date);
}

function dateTime(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(date);
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function label(text: string): string {
  return `<span style="font-size:9.5px;letter-spacing:0.24em;text-transform:uppercase;color:${LABEL}">${escapeHtml(text)}</span>`;
}

function row(name: string, value: string, last = false): string {
  const border = last ? '' : `border-bottom:1px solid ${LINE};`;
  return `<tr>
    <td style="padding:14px 0;${border}">${label(name)}</td>
    <td align="right" style="padding:14px 0;${border}font-size:14px;color:${PAPER};">${escapeHtml(value)}</td>
  </tr>`;
}

export function buildWelcomeMail(data: WelcomeMailData): OutgoingMail {
  const greeting = data.firstName ? `Obrigado, ${data.firstName}.` : 'Obrigado.';
  const amount = formatBrl(data.amountCents);

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Assinatura confirmada</title>
</head>
<body style="margin:0;padding:0;background:${INK};font-family:${FONT};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Pagamento identificado — seu acesso ao LoopGate já está liberado.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${INK};padding:32px 16px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;">

<tr><td style="padding-bottom:30px;">
  <span style="font-size:12px;font-weight:600;letter-spacing:0.3em;color:${PAPER};">S Y L U X</span>
  <span style="font-size:10px;letter-spacing:0.24em;color:${LABEL};padding-left:10px;">LOOPGATE</span>
</td></tr>

<tr><td style="background:${INK_2};border:1px solid ${LINE};border-radius:24px;padding:34px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    <tr><td style="padding-bottom:18px;">${label('Pagamento identificado')}</td></tr>
    <tr><td style="font-size:30px;font-weight:300;letter-spacing:-0.04em;line-height:1.1;color:${PAPER};padding-bottom:16px;">
      ${escapeHtml(greeting)}<br>Seu acesso está liberado.
    </td></tr>
    <tr><td style="font-size:14.5px;line-height:1.66;color:${BODY};padding-bottom:28px;">
      Recebemos sua transferência e liberamos o plano <strong style="color:${PAPER};font-weight:600;">${escapeHtml(data.planName)}</strong>
      na sua conta. As ferramentas correspondentes já aparecem no painel — não há nada mais a fazer.
    </td></tr>
    <tr><td style="padding-bottom:28px;">
      <a href="${escapeHtml(data.dashboardUrl)}" style="display:inline-block;background:${PAPER};color:${INK};font-size:14px;font-weight:600;text-decoration:none;padding:14px 30px;border-radius:999px;">Abrir meu painel</a>
    </td></tr>
    ${
      data.pageUrl
        ? `<tr><td style="padding-bottom:4px;">${label('Sua página')}</td></tr>
    <tr><td style="font-size:14px;color:${PAPER};padding-bottom:4px;"><a href="${escapeHtml(data.pageUrl)}" style="color:${PAPER};text-decoration:underline;">${escapeHtml(data.pageUrl.replace(/^https?:\/\//, ''))}</a></td></tr>`
        : ''
    }
  </table>
</td></tr>

<tr><td style="height:14px;"></td></tr>

<tr><td style="background:${INK_2};border:1px solid ${LINE};border-radius:24px;padding:34px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    <tr><td colspan="2" style="padding-bottom:20px;">${label('Comprovante')}</td></tr>
    ${row('Valor', amount)}
    ${row('Plano', `${data.planName} · ${data.planPeriodLabel}`)}
    ${row('Pagador', data.receipt.payerName)}
    ${data.receipt.document ? row('Documento', data.receipt.document) : ''}
    ${row('Origem', data.receipt.bank)}
    ${row('Identificado em', dateTime(data.receipt.paidAt))}
    ${row('Referência', data.receipt.reference)}
    ${row('Válido até', longDate(data.renewsAt), true)}
  </table>
</td></tr>

<tr><td style="padding:26px 6px 0;font-size:12px;line-height:1.7;color:${LABEL};">
  Guarde este e-mail como comprovante. Dúvidas ou ajustes no plano: basta responder aqui.
</td></tr>
<tr><td style="padding:18px 6px 0;">
  <span style="font-size:9.5px;letter-spacing:0.24em;text-transform:uppercase;color:${LABEL};">© 2026 Sylux Technologies</span>
</td></tr>

</table>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    `${greeting} Seu acesso ao LoopGate está liberado.`,
    '',
    `Plano: ${data.planName} (${data.planPeriodLabel})`,
    `Valor: ${amount}`,
    `Pagador: ${data.receipt.payerName}`,
    ...(data.receipt.document ? [`Documento: ${data.receipt.document}`] : []),
    `Origem: ${data.receipt.bank}`,
    `Identificado em: ${dateTime(data.receipt.paidAt)}`,
    `Referência: ${data.receipt.reference}`,
    `Válido até: ${longDate(data.renewsAt)}`,
    '',
    `Painel: ${data.dashboardUrl}`,
    ...(data.pageUrl ? [`Sua página: ${data.pageUrl}`] : []),
    '',
    '© 2026 Sylux Technologies',
  ].join('\n');

  return { to: data.to, subject: `Assinatura confirmada — plano ${data.planName}`, html, text };
}
