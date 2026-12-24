import type { OutgoingMail } from '../mail.service.js';
import {
  card,
  ctaRow,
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
  type StepItem,
} from './layout.js';
import { MAIL_REPLY_TO, MAIL_SENDER } from './welcome.js';

export interface AccountWelcomeMailData {
  to: string;
  firstName: string | null;
  onboardingUrl: string;
  dashboardUrl: string;
  plansUrl: string;
  preferencesUrl?: string | null;
}

const STEPS: StepItem[] = [
  {
    title: 'Escolha seu endereço',
    text: 'É o link que você vai divulgar. Fica reservado para você assim que confirmar.',
  },
  {
    title: 'Adicione suas redes',
    text: 'Cole o @ ou o link. Cada rede vira uma telinha na sua página, com capa e prévia.',
  },
  {
    title: 'Deixe o LoopGate AI montar o trailer',
    text: 'Um toque e a telinha ganha um mini vídeo em loop, feito a partir do que você posta.',
  },
];

function hostOf(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

export function buildAccountWelcomeMail(data: AccountWelcomeMailData): OutgoingMail {
  const greeting = data.firstName ? `Boas-vindas, ${data.firstName}.` : 'Boas-vindas.';
  const preferencesUrl = data.preferencesUrl ?? data.dashboardUrl;

  const hero = card(
    [
      eyebrowRow('Conta criada', { dot: true }),
      spacerRow(16),
      headingRow(`${escapeHtml(greeting)}<br>Falta só ${strong('escolher seu endereço.')}`),
      spacerRow(16),
      leadRow(
        'Sua conta no LoopGate já existe. O próximo passo leva menos de um minuto: definir o endereço da sua página e cadastrar as redes que você quer mostrar.',
      ),
      spacerRow(26),
      ctaRow('Escolher meu endereço', data.onboardingUrl),
    ].join('\n'),
  );

  const steps = card(
    [eyebrowRow('Como funciona'), spacerRow(12), stepsRow(STEPS)].join('\n'),
  );

  const closing = card(
    [
      eyebrowRow('Enquanto isso'),
      spacerRow(14),
      leadRow(
        `Você pode montar a página inteira antes de decidir qualquer coisa sobre plano. Quando quiser comparar o que cada um libera, os planos estão ${strong('sempre à mão')} no painel.`,
      ),
      spacerRow(22),
      linkRow('Planos e preços', data.plansUrl, hostOf(data.plansUrl)),
      spacerRow(18),
      noteRow('Se não foi você que criou esta conta, pode ignorar este e-mail: sem o acesso ao seu Google, ninguém entra nela.'),
    ].join('\n'),
  );

  const html = renderMailDocument({
    title: 'Boas-vindas ao LoopGate',
    preheader: 'Sua conta está criada. Escolha o endereço da sua página e comece a montar.',
    kicker: 'Boas-vindas',
    sections: [hero, spacerRow(14), steps, spacerRow(14), closing],
    footer: [
      'Este é o único e-mail de boas-vindas que enviamos.',
      `Enviado por ${MAIL_SENDER}. As respostas chegam em <a class="lg-foot" href="mailto:${MAIL_REPLY_TO}" style="color:inherit;text-decoration:underline;">${MAIL_REPLY_TO}</a>.`,
      `Você recebeu este aviso porque uma conta do LoopGate foi criada para ${escapeHtml(data.to)}. Os demais avisos você ajusta em <a class="lg-foot" href="${safeUrl(preferencesUrl)}" style="color:inherit;text-decoration:underline;">preferências de e-mail</a>.`,
      '© 2026 Sylux Technologies · LoopGate',
    ],
  });

  const text = [
    `${greeting} Sua conta no LoopGate está criada.`,
    '',
    'O próximo passo leva menos de um minuto: definir o endereço da sua página e cadastrar as redes que você quer mostrar.',
    '',
    ...STEPS.map((step, index) => `${String(index + 1).padStart(2, '0')}. ${step.title} — ${step.text}`),
    '',
    `Escolher meu endereço: ${data.onboardingUrl}`,
    `Planos e preços: ${data.plansUrl}`,
    '',
    'Se não foi você que criou esta conta, pode ignorar este e-mail: sem o acesso ao seu Google, ninguém entra nela.',
    `Enviado por ${MAIL_SENDER}. As respostas chegam em ${MAIL_REPLY_TO}.`,
    `Preferências de e-mail: ${preferencesUrl}`,
    '',
    '© 2026 Sylux Technologies · LoopGate',
  ].join('\n');

  return { to: data.to, subject: 'Boas-vindas ao LoopGate', html, text };
}
