import { formatBrl } from '../../billing/plans.js';
import type { TrialEndCopy } from '../../billing/trial-end-copy.schema.js';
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
  noteRow,
  renderMailDocument,
  safeUrl,
  spacerRow,
  stepsRow,
  strong,
  type DataRow,
} from './layout.js';
import { MAIL_REPLY_TO, MAIL_SENDER } from './welcome.js';

export interface TrialEndPlanOffer {
  code: string;
  name: string;
  priceCents: number;
  periodLabel: string;
}

export interface TrialEndMailData {
  to: string;
  firstName: string | null;
  copy: TrialEndCopy;
  recommended: TrialEndPlanOffer;
  alternatives: TrialEndPlanOffer[];
  checkoutUrl: string;
  plansUrl: string;
  dashboardUrl: string;
  pageUrl: string | null;
  preferencesUrl?: string | null;
}

function hostOf(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

function upperFirst(value: string): string {
  return value.length > 0 ? `${value[0]!.toLocaleUpperCase('pt-BR')}${value.slice(1)}` : value;
}

export function buildTrialEndMail(data: TrialEndMailData): OutgoingMail {
  const { copy } = data;
  const preferencesUrl = data.preferencesUrl ?? data.dashboardUrl;
  const greeting = data.firstName ? `${data.firstName}, ` : '';
  const opening = greeting ? `${greeting}${copy.headline}` : upperFirst(copy.headline);
  const heading = `${escapeHtml(opening)}<br>${strong(escapeHtml(copy.headlineAccent))}`;

  const hero = card(
    [
      eyebrowRow('Período de teste encerrado', { dot: true }),
      spacerRow(16),
      headingRow(heading),
      spacerRow(16),
      leadRow(escapeHtml(copy.lead)),
      spacerRow(26),
      ctaRow(copy.ctaLabel, data.checkoutUrl),
      ...(data.pageUrl ? [spacerRow(26), linkRow('Sua página', data.pageUrl, hostOf(data.pageUrl))] : []),
    ].join('\n'),
  );

  const story = card(
    copy.body
      .flatMap((paragraph, index) => (index === 0 ? [leadRow(escapeHtml(paragraph))] : [spacerRow(18), leadRow(escapeHtml(paragraph))]))
      .join('\n'),
  );

  const stake = card(
    [
      eyebrowRow('O que saiu do ar'),
      spacerRow(12),
      stepsRow(copy.atStake.map((item) => ({ title: item.title, text: item.text }))),
    ].join('\n'),
  );

  const rows: DataRow[] = data.alternatives.map((plan) => ({
    label: plan.name,
    value: `${formatBrl(plan.priceCents)} ${plan.periodLabel}`,
  }));

  const offer = card(
    [
      eyebrowRow('Para voltar ao ar'),
      spacerRow(14),
      amountRow(formatBrl(data.recommended.priceCents)),
      spacerRow(6),
      leadRow(`${escapeHtml(data.recommended.name)} · ${escapeHtml(data.recommended.periodLabel)}`),
      spacerRow(18),
      leadRow(escapeHtml(copy.planReason)),
      ...(rows.length > 0 ? [spacerRow(22), dataTableRow(rows)] : []),
      spacerRow(26),
      ctaRow(copy.ctaLabel, data.checkoutUrl),
      spacerRow(26),
      linkRow('Comparar os planos', data.plansUrl, hostOf(data.plansUrl)),
      spacerRow(18),
      noteRow(escapeHtml(copy.closing)),
    ].join('\n'),
  );

  const html = renderMailDocument({
    title: copy.subject,
    preheader: copy.preheader,
    kicker: 'Seu teste',
    sections: [hero, spacerRow(14), story, spacerRow(14), stake, spacerRow(14), offer],
    footer: [
      'Nada foi apagado: links, capas e trailers continuam guardados na sua conta.',
      `Enviado por ${MAIL_SENDER}. As respostas chegam em <a class="lg-foot" href="mailto:${MAIL_REPLY_TO}" style="color:inherit;text-decoration:underline;">${MAIL_REPLY_TO}</a>.`,
      `Você recebeu este aviso porque o período de teste do LoopGate de ${escapeHtml(data.to)} terminou. Os avisos da conta você ajusta em <a class="lg-foot" href="${safeUrl(preferencesUrl)}" style="color:inherit;text-decoration:underline;">preferências de e-mail</a>.`,
      '© 2026 Sylux Technologies · LoopGate',
    ],
  });

  const text = [
    `${opening} ${copy.headlineAccent}`,
    '',
    copy.lead,
    '',
    ...copy.body.flatMap((paragraph) => [paragraph, '']),
    'O que saiu do ar:',
    ...copy.atStake.map((item, index) => `${String(index + 1).padStart(2, '0')}. ${item.title}: ${item.text}`),
    '',
    `${data.recommended.name}: ${formatBrl(data.recommended.priceCents)} ${data.recommended.periodLabel}`,
    ...data.alternatives.map((plan) => `${plan.name}: ${formatBrl(plan.priceCents)} ${plan.periodLabel}`),
    '',
    copy.planReason,
    '',
    `${copy.ctaLabel}: ${data.checkoutUrl}`,
    `Comparar os planos: ${data.plansUrl}`,
    ...(data.pageUrl ? [`Sua página: ${data.pageUrl}`] : []),
    '',
    copy.closing,
    '',
    'Nada foi apagado: links, capas e trailers continuam guardados na sua conta.',
    `Enviado por ${MAIL_SENDER}. As respostas chegam em ${MAIL_REPLY_TO}.`,
    `Preferências de e-mail: ${preferencesUrl}`,
    '',
    '© 2026 Sylux Technologies · LoopGate',
  ].join('\n');

  return { to: data.to, subject: copy.subject, html, text };
}
