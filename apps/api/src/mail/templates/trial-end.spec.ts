import { describe, expect, it } from 'vitest';
import { buildTrialEndMail, type TrialEndMailData } from './trial-end.js';
import { sanitizeTrialEndCopy, type TrialEndCopy } from '../../billing/trial-end-copy.schema.js';

function copy(overrides: Partial<TrialEndCopy> = {}): TrialEndCopy {
  return sanitizeTrialEndCopy({
    personalized: true,
    readAs: 'Revenda de seminovos',
    subject: 'O link da sua garagem parou de abrir',
    preheader: 'Quem pede a ficha do carro no direct cai numa página vazia desde hoje.',
    headline: 'seu estoque saiu do ar',
    headlineAccent: 'e o link continua circulando.',
    lead: 'Quem clicou hoje no endereço que você divulga não encontrou o estoque.',
    body: ['Você reuniu quatro canais em um endereço só.', 'Reativar leva um minuto e o endereço é o mesmo.'],
    atStake: [
      { title: 'Quatro canais fora do ar', text: 'O endereço abre vazio para quem clicar.' },
      { title: 'Dois trailers parados', text: 'Os vídeos em loop deixam de rodar nas telinhas.' },
    ],
    recommendedPlan: 'ANNUAL',
    planReason: 'Estoque muda toda semana, e no anual você não volta a pensar nisso.',
    ctaLabel: 'Reativar minha página',
    closing: 'Tudo continua guardado até você reativar.',
    ...overrides,
  });
}

function data(overrides: Partial<TrialEndMailData> = {}): TrialEndMailData {
  return {
    to: 'ana@example.com',
    firstName: 'Ana',
    copy: copy(),
    recommended: { code: 'ANNUAL', name: 'Anual', priceCents: 24000, periodLabel: 'por ano' },
    alternatives: [{ code: 'MONTHLY', name: 'Mensal', priceCents: 2700, periodLabel: 'por mês' }],
    checkoutUrl: 'https://loopgate.com.br/app/assinatura?plano=ANNUAL',
    plansUrl: 'https://loopgate.com.br/planos',
    dashboardUrl: 'https://loopgate.com.br/app',
    pageUrl: 'https://loopgate.com.br/garagemana',
    ...overrides,
  };
}

describe('e-mail de fim de teste', () => {
  it('usa o assunto escrito para aquele cliente', () => {
    expect(buildTrialEndMail(data()).subject).toBe('O link da sua garagem parou de abrir');
  });

  it('abre chamando a pessoa pelo primeiro nome', () => {
    const mail = buildTrialEndMail(data());
    expect(mail.html).toContain('Ana, seu estoque saiu do ar');
    expect(mail.text.startsWith('Ana, seu estoque saiu do ar')).toBe(true);
  });

  it('sem o primeiro nome, o titulo comeca com maiuscula', () => {
    const mail = buildTrialEndMail(data({ firstName: null }));
    expect(mail.html).toContain('Seu estoque saiu do ar');
    expect(mail.text.startsWith('Seu estoque saiu do ar')).toBe(true);
    expect(mail.html).not.toContain('undefined');
  });

  it('leva o botao e o texto para o checkout do plano recomendado', () => {
    const mail = buildTrialEndMail(data());
    expect(mail.html).toContain('https://loopgate.com.br/app/assinatura?plano=ANNUAL');
    expect(mail.text).toContain('https://loopgate.com.br/app/assinatura?plano=ANNUAL');
  });

  it('mostra o preco do recomendado e lista o outro plano', () => {
    const mail = buildTrialEndMail(data());
    expect(mail.html).toContain('R$ 240,00');
    expect(mail.html).toContain('Mensal');
    expect(mail.text).toContain('Mensal: R$ 27,00 por mês');
  });

  it('nao usa travessao nem traco medio', () => {
    const mail = buildTrialEndMail(data());
    expect(mail.html).not.toMatch(/[\u2014\u2013]/);
    expect(mail.text).not.toMatch(/[\u2014\u2013]/);
    expect(mail.subject).not.toMatch(/[\u2014\u2013]/);
  });

  it('escapa o conteudo gerado antes de montar o html', () => {
    const mail = buildTrialEndMail(data({ copy: copy({ lead: 'Olhe <script>alert(1)</script> aqui' }) }));
    expect(mail.html).not.toContain('<script>alert(1)</script>');
    expect(mail.html).toContain('&lt;script&gt;');
  });

  it('omite o bloco da pagina quando a conta nao tem perfil', () => {
    const mail = buildTrialEndMail(data({ pageUrl: null }));
    expect(mail.html).not.toContain('Sua página');
    expect(mail.text).not.toContain('Sua página:');
  });

  it('nao quebra quando o plano recomendado e o unico disponivel', () => {
    const mail = buildTrialEndMail(data({ alternatives: [] }));
    expect(mail.html).toContain('Reativar minha página');
    expect(mail.text).toContain('Anual: R$ 240,00 por ano');
  });

  it('o preheader entra escondido no topo do documento', () => {
    const mail = buildTrialEndMail(data());
    expect(mail.html).toContain('Quem pede a ficha do carro no direct cai numa página vazia desde hoje.');
  });
});
