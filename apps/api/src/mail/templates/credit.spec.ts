import { describe, expect, it } from 'vitest';
import { buildCreditMail, type CreditMailData } from './credit.js';
import { MAIL_REPLY_TO, MAIL_SENDER } from './welcome.js';

function makeData(overrides: Partial<CreditMailData> = {}): CreditMailData {
  return {
    to: 'ana@empresa.com',
    firstName: 'Ana',
    creditCents: 5000,
    balanceLabel: 'R$ 120,00',
    reachPeople: 7500,
    dashboardUrl: 'https://loopgate.com.br/app',
    campaignsUrl: 'https://loopgate.com.br/app/campanhas',
    receipt: {
      reference: 'LG-7K2M9Q',
      payerName: 'Ana Paula Ribeiro',
      bank: 'Nubank',
      paidAt: new Date('2026-12-23T18:42:00.000Z'),
      document: '***.123.456-**',
    },
    ...overrides,
  };
}

describe('buildCreditMail', () => {
  it('formats the credit in BRL on both parts', () => {
    const mail = buildCreditMail(makeData());
    expect(mail.html).toContain('R$ 50,00');
    expect(mail.text).toContain('Crédito adicionado: R$ 50,00');
    expect(mail.subject).toBe('Crédito de R$ 50,00 confirmado');
  });

  it('keeps every receipt fact the user needs', () => {
    const mail = buildCreditMail(makeData());
    for (const fact of ['Ana Paula Ribeiro', 'Nubank', 'LG-7K2M9Q', '***.123.456-**', 'R$ 120,00']) {
      expect(mail.html).toContain(fact);
      expect(mail.text).toContain(fact);
    }
    expect(mail.html).toContain('23/12/2026');
  });

  it('masks a raw document before it reaches the HTML and the plain text', () => {
    const mail = buildCreditMail(makeData({ receipt: { ...makeData().receipt, document: '12345678901' } }));
    expect(mail.html).not.toContain('12345678901');
    expect(mail.text).not.toContain('12345678901');
    expect(mail.html).toContain('***.456.789-**');
  });

  it('drops the optional document row when the bank did not send one', () => {
    const mail = buildCreditMail(makeData({ receipt: { ...makeData().receipt, document: null } }));
    expect(mail.html).not.toContain('Documento');
    expect(mail.text).not.toContain('Documento');
  });

  it('shows the estimated reach only when there is one', () => {
    const withReach = buildCreditMail(makeData());
    expect(withReach.html).toContain('7.500');
    expect(withReach.text).toContain('Alcance estimado: cerca de 7.500 pessoas');

    const without = buildCreditMail(makeData({ reachPeople: null }));
    expect(without.html).not.toContain('Dá para alcançar');
    expect(without.text).not.toContain('Alcance estimado');
  });

  it('escapes the payer name that came from the bank e-mail', () => {
    const mail = buildCreditMail(makeData({ receipt: { ...makeData().receipt, payerName: '<b>Ana</b>' } }));
    expect(mail.html).not.toContain('<b>Ana</b>');
    expect(mail.html).toContain('&lt;b&gt;Ana&lt;/b&gt;');
  });

  it('greets without a name when the account has none', () => {
    const mail = buildCreditMail(makeData({ firstName: null }));
    expect(mail.html).toContain('Obrigado.<br>');
    expect(mail.text.startsWith('Obrigado. Seu crédito')).toBe(true);
  });

  it('explains when the credit actually leaves the balance', () => {
    const mail = buildCreditMail(makeData());
    expect(mail.html).toContain('só sai da conta quando uma campanha sua é aprovada');
    expect(mail.text).toContain('só sai da conta quando uma campanha sua é aprovada');
  });

  it('signs off with the production sender, reply-to and legal line', () => {
    const mail = buildCreditMail(makeData());
    expect(mail.html).toContain(MAIL_SENDER);
    expect(mail.html).toContain(MAIL_REPLY_TO);
    expect(mail.html).toContain('© 2026 Sylux Technologies · LoopGate');
  });

  it('never lets a hostile URL become a javascript href', () => {
    const mail = buildCreditMail(makeData({ dashboardUrl: 'javascript:alert(1)' }));
    expect(mail.html).not.toContain('javascript:');
    expect(mail.html).toContain('href="#"');
  });

  it('stays inside the e-mail client constraints', () => {
    const mail = buildCreditMail(makeData());
    expect(mail.html).toContain('max-width:600px');
    expect(mail.html).toContain('prefers-color-scheme: dark');
    expect(mail.html).not.toContain('<img');
    expect(mail.html).not.toMatch(/position\s*:\s*(absolute|fixed|relative)/);
    expect(mail.html).not.toMatch(/display\s*:\s*(flex|grid)/);
  });
});
