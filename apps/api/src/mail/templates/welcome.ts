import { formatBrl } from '../../billing/plans.js';
import type { OutgoingMail } from '../mail.service.js';
import {
  amountRow,
  card,
  ctaRow,
  dataTableRow,
  escapeHtml,
  eyebrowRow,
  headingRow,
  leadRow,
  linkRow,
  maskDocument,
  renderMailDocument,
  safeUrl,
  spacerRow,
  strong,
  type DataRow,
} from './layout.js';

export interface WelcomeMailData {
  to: string;
  firstName: string | null;
  planName: string;
  planPeriodLabel: string;
  amountCents: number;
  renewsAt: Date;
  pageUrl: string | null;
  dashboardUrl: string;
  preferencesUrl?: string | null;
  receipt: {
    reference: string;
    payerName: string;
    bank: string;
    paidAt: Date;
    document: string | null;
  };
}

export const MAIL_SENDER = 'no-reply@sylux.com.br';
export const MAIL_REPLY_TO = 'contato@sylux.com.br';

function longDate(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Sao_Paulo',
  }).format(date);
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

function hostOf(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

export function buildWelcomeMail(data: WelcomeMailData): OutgoingMail {
  const greeting = data.firstName ? `Obrigado, ${data.firstName}.` : 'Obrigado.';
  const amount = formatBrl(data.amountCents);
  const document = data.receipt.document ? maskDocument(data.receipt.document) : null;
  const preferencesUrl = data.preferencesUrl ?? data.dashboardUrl;

  const rows: DataRow[] = [
    { label: 'Pagador', value: data.receipt.payerName },
    ...(document ? [{ label: 'Documento', value: document, mono: true }] : []),
    { label: 'Origem', value: data.receipt.bank },
    { label: 'Identificado em', value: dateTime(data.receipt.paidAt), mono: true },
    { label: 'Referência', value: data.receipt.reference, mono: true },
    { label: 'Válido até', value: longDate(data.renewsAt) },
  ];

  const hero = card(
    [
      eyebrowRow('Pagamento identificado', { dot: true }),
      spacerRow(16),
      headingRow(`${escapeHtml(greeting)}<br>Seu acesso está ${strong('liberado.')}`),
      spacerRow(16),
      leadRow(
        `Recebemos sua transferência e ativamos o plano ${strong(data.planName)} na sua conta. As ferramentas já estão no painel — não há mais nada a fazer.`,
      ),
      spacerRow(26),
      ctaRow('Abrir meu painel', data.dashboardUrl),
      ...(data.pageUrl ? [spacerRow(26), linkRow('Sua página', data.pageUrl, hostOf(data.pageUrl))] : []),
    ].join('\n'),
  );

  const receipt = card(
    [
      eyebrowRow('Comprovante'),
      spacerRow(14),
      amountRow(amount),
      spacerRow(6),
      leadRow(`${escapeHtml(data.planName)} · ${escapeHtml(data.planPeriodLabel)}`),
      spacerRow(22),
      dataTableRow(rows),
    ].join('\n'),
  );

  const html = renderMailDocument({
    title: 'Assinatura confirmada',
    preheader: `Pagamento de ${amount} identificado. Plano ${data.planName} liberado na sua conta.`,
    kicker: 'Comprovante',
    sections: [hero, spacerRow(14), receipt],
    footer: [
      'Guarde este e-mail: ele é o comprovante da sua assinatura.',
      `Enviado por ${MAIL_SENDER}. As respostas chegam em <a class="lg-foot" href="mailto:${MAIL_REPLY_TO}" style="color:inherit;text-decoration:underline;">${MAIL_REPLY_TO}</a>.`,
      `Você recebeu este aviso porque uma assinatura do LoopGate foi ativada para ${escapeHtml(data.to)}. Comprovantes de pagamento são sempre enviados; os demais avisos você ajusta em <a class="lg-foot" href="${safeUrl(preferencesUrl)}" style="color:inherit;text-decoration:underline;">preferências de e-mail</a>.`,
      '© 2026 Sylux Technologies · LoopGate',
    ],
  });

  const text = [
    `${greeting} Seu acesso ao LoopGate está liberado.`,
    '',
    `Plano: ${data.planName} (${data.planPeriodLabel})`,
    `Valor: ${amount}`,
    `Pagador: ${data.receipt.payerName}`,
    ...(document ? [`Documento: ${document}`] : []),
    `Origem: ${data.receipt.bank}`,
    `Identificado em: ${dateTime(data.receipt.paidAt)}`,
    `Referência: ${data.receipt.reference}`,
    `Válido até: ${longDate(data.renewsAt)}`,
    '',
    `Painel: ${data.dashboardUrl}`,
    ...(data.pageUrl ? [`Sua página: ${data.pageUrl}`] : []),
    '',
    'Guarde este e-mail: ele é o comprovante da sua assinatura.',
    `Enviado por ${MAIL_SENDER}. As respostas chegam em ${MAIL_REPLY_TO}.`,
    `Preferências de e-mail: ${preferencesUrl}`,
    '',
    '© 2026 Sylux Technologies · LoopGate',
  ].join('\n');

  return { to: data.to, subject: `Assinatura confirmada — plano ${data.planName}`, html, text };
}
