import { describe, expect, it } from 'vitest';
import { escapeHtml, maskDocument, safeUrl } from './layout.js';
import { buildWelcomeMail, MAIL_REPLY_TO, MAIL_SENDER, type WelcomeMailData } from './welcome.js';

function makeData(overrides: Partial<WelcomeMailData> = {}): WelcomeMailData {
  return {
    to: 'ana@empresa.com',
    firstName: 'Ana',
    planName: 'Mensal',
    planPeriodLabel: 'por mês',
    amountCents: 2700,
    renewsAt: new Date('2027-01-23T12:00:00.000Z'),
    pageUrl: 'https://loopgate.com.br/ana',
    dashboardUrl: 'https://loopgate.com.br/app',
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

describe('maskDocument', () => {
  it('keeps a document the bank already masked', () => {
    expect(maskDocument('***.123.456-**')).toBe('***.123.456-**');
  });

  it('masks a raw CPF down to the middle digits', () => {
    expect(maskDocument('123.456.789-01')).toBe('***.456.789-**');
    expect(maskDocument('12345678901')).toBe('***.456.789-**');
  });

  it('masks a raw CNPJ down to the middle digits', () => {
    expect(maskDocument('12.345.678/0001-95')).toBe('**.345.678/0001-**');
  });

  it('masks anything else it cannot recognise, keeping only the last four digits', () => {
    expect(maskDocument('A1B2C3D4E5F6G7')).toBe('***4567');
    expect(maskDocument('99')).toBe('**');
  });

  it('returns an empty string for blank input', () => {
    expect(maskDocument('   ')).toBe('');
  });
});

describe('escapeHtml', () => {
  it('neutralises every character that could open a tag or an attribute', () => {
    expect(escapeHtml(`<img src=x onerror="a">&'`)).toBe('&lt;img src=x onerror=&quot;a&quot;&gt;&amp;&#39;');
  });
});

describe('safeUrl', () => {
  it('accepts http and https', () => {
    expect(safeUrl('https://loopgate.com.br/app')).toBe('https://loopgate.com.br/app');
    expect(safeUrl('http://loopgate.com.br/app')).toBe('http://loopgate.com.br/app');
  });

  it('refuses any other scheme', () => {
    expect(safeUrl('javascript:alert(1)')).toBe('#');
    expect(safeUrl('data:text/html,<script>')).toBe('#');
  });
});

describe('buildWelcomeMail', () => {
  it('escapes the payer name that came from the bank e-mail', () => {
    const mail = buildWelcomeMail(
      makeData({
        receipt: { ...makeData().receipt, payerName: '<img src=x onerror="alert(1)">Ana & Cia' },
      }),
    );
    expect(mail.html).not.toContain('<img src=x');
    expect(mail.html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;Ana &amp; Cia');
  });

  it('escapes the first name used in the greeting', () => {
    const mail = buildWelcomeMail(makeData({ firstName: '</td><script>bad()</script>' }));
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;/td&gt;&lt;script&gt;bad()&lt;/script&gt;');
  });

  it('masks a raw document before it reaches the HTML and the plain text', () => {
    const mail = buildWelcomeMail(makeData({ receipt: { ...makeData().receipt, document: '123.456.789-01' } }));
    expect(mail.html).toContain('***.456.789-**');
    expect(mail.html).not.toContain('123.456.789-01');
    expect(mail.text).toContain('Documento: ***.456.789-**');
  });

  it('formats the amount in BRL', () => {
    expect(buildWelcomeMail(makeData({ amountCents: 2700 })).html).toContain('R$ 27,00');
    expect(buildWelcomeMail(makeData({ amountCents: 27000 })).html).toContain('R$ 270,00');
    expect(buildWelcomeMail(makeData({ amountCents: 0 })).html).toContain('R$ 0,00');
    expect(buildWelcomeMail(makeData({ amountCents: 2700 })).text).toContain('Valor: R$ 27,00');
  });

  it('drops the optional document row when the bank did not send one', () => {
    const mail = buildWelcomeMail(makeData({ receipt: { ...makeData().receipt, document: null } }));
    expect(mail.html).not.toContain('DOCUMENTO');
    expect(mail.html).not.toContain('Documento');
    expect(mail.text).not.toContain('Documento:');
  });

  it('drops the public page block when the user has no profile yet', () => {
    const mail = buildWelcomeMail(makeData({ pageUrl: null }));
    expect(mail.html).not.toContain('Sua página');
    expect(mail.text).not.toContain('Sua página:');
  });

  it('greets without a name when the account has none', () => {
    const mail = buildWelcomeMail(makeData({ firstName: null }));
    expect(mail.html).toContain('Obrigado.');
    expect(mail.html).not.toContain('Obrigado, ');
    expect(mail.text.startsWith('Obrigado. Seu acesso')).toBe(true);
  });

  it('keeps every receipt fact the user needs', () => {
    const mail = buildWelcomeMail(makeData());
    for (const fragment of [
      'Mensal',
      'por mês',
      'R$ 27,00',
      'Ana Paula Ribeiro',
      '***.123.456-**',
      'Nubank',
      'LG-7K2M9Q',
      '23 de janeiro de 2027',
      'loopgate.com.br/ana',
    ]) {
      expect(mail.html).toContain(fragment);
      expect(mail.text).toContain(fragment);
    }
    expect(mail.html).toContain('23/12/2026');
  });

  it('signs off with the production sender, reply-to and legal line', () => {
    const mail = buildWelcomeMail(makeData());
    expect(mail.html).toContain(MAIL_SENDER);
    expect(mail.html).toContain(`mailto:${MAIL_REPLY_TO}`);
    expect(mail.html).toContain('ana@empresa.com');
    expect(mail.html).toContain('preferências de e-mail');
    expect(mail.html).toContain('© 2026 Sylux Technologies · LoopGate');
    expect(mail.text).toContain(MAIL_REPLY_TO);
  });

  it('uses the explicit preferences URL when one is given', () => {
    const mail = buildWelcomeMail(makeData({ preferencesUrl: 'https://loopgate.com.br/app/conta' }));
    expect(mail.html).toContain('https://loopgate.com.br/app/conta');
    expect(mail.text).toContain('Preferências de e-mail: https://loopgate.com.br/app/conta');
  });

  it('never lets a hostile URL become a javascript href', () => {
    const mail = buildWelcomeMail(makeData({ dashboardUrl: 'javascript:alert(1)' }));
    expect(mail.html).not.toContain('javascript:alert(1)');
    expect(mail.html).toContain('href="#"');
  });

  it('stays inside the e-mail client constraints', () => {
    const mail = buildWelcomeMail(makeData());
    expect(mail.html).toContain('max-width:600px');
    expect(mail.html).toContain('prefers-color-scheme: dark');
    expect(mail.html).not.toContain('<img');
    expect(mail.html).not.toMatch(/position\s*:\s*(absolute|fixed|relative)/);
    expect(mail.html).not.toMatch(/display\s*:\s*(flex|grid)/);
    expect(mail.subject).toBe('Assinatura confirmada — plano Mensal');
  });
});
