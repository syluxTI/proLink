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
  noteRow,
  renderMailDocument,
  safeUrl,
  spacerRow,
  strong,
  type DataRow,
} from './layout.js';
import { MAIL_REPLY_TO, MAIL_SENDER } from './welcome.js';

export interface CreditMailData {
  to: string;
  firstName: string | null;
  creditCents: number;
  balanceLabel: string;
  reachPeople: number | null;
  dashboardUrl: string;
  campaignsUrl: string;
  preferencesUrl?: string | null;
  receipt: {
    reference: string;
    payerName: string;
    bank: string;
    paidAt: Date;
    document: string | null;
  };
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

function people(value: number): string {
  return new Intl.NumberFormat('pt-BR').format(value);
}

function hostOf(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

export function buildCreditMail(data: CreditMailData): OutgoingMail {
  const greeting = data.firstName ? `Obrigado, ${data.firstName}.` : 'Obrigado.';
  const amount = formatBrl(data.creditCents);
  const document = data.receipt.document ? maskDocument(data.receipt.document) : null;
  const preferencesUrl = data.preferencesUrl ?? data.dashboardUrl;

  const rows: DataRow[] = [
    { label: 'Pagador', value: data.receipt.payerName },
    ...(document ? [{ label: 'Documento', value: document, mono: true }] : []),
    { label: 'Origem', value: data.receipt.bank },
    { label: 'Identificado em', value: dateTime(data.receipt.paidAt), mono: true },
    { label: 'Referência', value: data.receipt.reference, mono: true },
    { label: 'Saldo disponível', value: data.balanceLabel },
  ];

  const reachLine =
    data.reachPeople && data.reachPeople > 0
      ? ` Dá para alcançar cerca de ${strong(`${people(data.reachPeople)} pessoas`)}, dependendo do público que você escolher.`
      : '';

  const hero = card(
    [
      eyebrowRow('Pagamento identificado', { dot: true }),
      spacerRow(16),
      headingRow(`${escapeHtml(greeting)}<br>Seu crédito está ${strong('disponível.')}`),
      spacerRow(16),
      leadRow(
        `Recebemos sua transferência e adicionamos ${strong(amount)} de crédito de tráfego à sua conta.${reachLine}`,
      ),
      spacerRow(26),
      ctaRow('Montar minha campanha', data.dashboardUrl),
      spacerRow(26),
      linkRow('Acompanhar campanhas', data.campaignsUrl, hostOf(data.campaignsUrl)),
    ].join('\n'),
  );

  const receipt = card(
    [
      eyebrowRow('Comprovante'),
      spacerRow(14),
      amountRow(amount),
      spacerRow(6),
      leadRow('Crédito de tráfego'),
      spacerRow(22),
      dataTableRow(rows),
      spacerRow(18),
      noteRow(
        'O crédito não expira e só sai da conta quando uma campanha sua é aprovada e entra no ar. Enquanto a campanha roda, o valor fica reservado e o gasto é abatido dia a dia.',
      ),
    ].join('\n'),
  );

  const html = renderMailDocument({
    title: 'Crédito de tráfego confirmado',
    preheader: `Pagamento de ${amount} identificado. O crédito já está disponível na sua conta.`,
    kicker: 'Comprovante',
    sections: [hero, spacerRow(14), receipt],
    footer: [
      'Guarde este e-mail: ele é o comprovante da sua compra de crédito.',
      `Enviado por ${MAIL_SENDER}. As respostas chegam em <a class="lg-foot" href="mailto:${MAIL_REPLY_TO}" style="color:inherit;text-decoration:underline;">${MAIL_REPLY_TO}</a>.`,
      `Você recebeu este aviso porque um crédito de tráfego foi adicionado à conta ${escapeHtml(data.to)}. Comprovantes de pagamento são sempre enviados; os demais avisos você ajusta em <a class="lg-foot" href="${safeUrl(preferencesUrl)}" style="color:inherit;text-decoration:underline;">preferências de e-mail</a>.`,
      '© 2026 Sylux Technologies · LoopGate',
    ],
  });

  const text = [
    `${greeting} Seu crédito de tráfego está disponível.`,
    '',
    `Crédito adicionado: ${amount}`,
    ...(data.reachPeople && data.reachPeople > 0 ? [`Alcance estimado: cerca de ${people(data.reachPeople)} pessoas`] : []),
    `Saldo disponível: ${data.balanceLabel}`,
    '',
    `Pagador: ${data.receipt.payerName}`,
    ...(document ? [`Documento: ${document}`] : []),
    `Origem: ${data.receipt.bank}`,
    `Identificado em: ${dateTime(data.receipt.paidAt)}`,
    `Referência: ${data.receipt.reference}`,
    '',
    'O crédito não expira e só sai da conta quando uma campanha sua é aprovada e entra no ar.',
    '',
    `Montar minha campanha: ${data.dashboardUrl}`,
    `Acompanhar campanhas: ${data.campaignsUrl}`,
    '',
    'Guarde este e-mail: ele é o comprovante da sua compra de crédito.',
    `Enviado por ${MAIL_SENDER}. As respostas chegam em ${MAIL_REPLY_TO}.`,
    `Preferências de e-mail: ${preferencesUrl}`,
    '',
    '© 2026 Sylux Technologies · LoopGate',
  ].join('\n');

  return { to: data.to, subject: `Crédito de ${amount} confirmado`, html, text };
}
