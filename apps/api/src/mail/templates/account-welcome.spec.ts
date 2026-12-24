import { describe, expect, it } from 'vitest';
import { buildAccountWelcomeMail, type AccountWelcomeMailData } from './account-welcome.js';
import { MAIL_REPLY_TO, MAIL_SENDER } from './welcome.js';

function makeData(overrides: Partial<AccountWelcomeMailData> = {}): AccountWelcomeMailData {
  return {
    to: 'ana@empresa.com',
    firstName: 'Ana',
    onboardingUrl: 'https://loopgate.com.br/app/comecar',
    dashboardUrl: 'https://loopgate.com.br/app',
    plansUrl: 'https://loopgate.com.br/planos',
    ...overrides,
  };
}

describe('buildAccountWelcomeMail', () => {
  it('greets by first name and points to the onboarding', () => {
    const mail = buildAccountWelcomeMail(makeData());
    expect(mail.html).toContain('Boas-vindas, Ana.');
    expect(mail.html).toContain('https://loopgate.com.br/app/comecar');
    expect(mail.text).toContain('Escolher meu endereço: https://loopgate.com.br/app/comecar');
  });

  it('greets without a name when the account has none', () => {
    const mail = buildAccountWelcomeMail(makeData({ firstName: null }));
    expect(mail.html).toContain('Boas-vindas.<br>');
    expect(mail.text.startsWith('Boas-vindas. Sua conta')).toBe(true);
  });

  it('escapes a hostile first name', () => {
    const mail = buildAccountWelcomeMail(makeData({ firstName: '<script>alert(1)</script>' }));
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
  });

  it('lists the three onboarding steps in both parts', () => {
    const mail = buildAccountWelcomeMail(makeData());
    for (const step of ['Escolha seu endereço', 'Adicione suas redes', 'Deixe o LoopGate AI montar o trailer']) {
      expect(mail.html).toContain(step);
      expect(mail.text).toContain(step);
    }
    expect(mail.text).toContain('01.');
    expect(mail.text).toContain('03.');
  });

  it('tells the reader what to do if the account is not theirs', () => {
    const mail = buildAccountWelcomeMail(makeData());
    expect(mail.html).toContain('Se não foi você que criou esta conta');
    expect(mail.text).toContain('Se não foi você que criou esta conta');
  });

  it('promises nothing about trial dates it cannot know', () => {
    const mail = buildAccountWelcomeMail(makeData());
    expect(mail.html).not.toMatch(/\d+\s*dias/);
    expect(mail.text).not.toMatch(/\d+\s*dias/);
  });

  it('signs off with the production sender, reply-to and legal line', () => {
    const mail = buildAccountWelcomeMail(makeData());
    expect(mail.html).toContain(MAIL_SENDER);
    expect(mail.html).toContain(MAIL_REPLY_TO);
    expect(mail.html).toContain('© 2026 Sylux Technologies · LoopGate');
  });

  it('never lets a hostile URL become a javascript href', () => {
    const mail = buildAccountWelcomeMail(makeData({ onboardingUrl: 'javascript:alert(1)' }));
    expect(mail.html).not.toContain('javascript:');
    expect(mail.html).toContain('href="#"');
  });

  it('falls back to the dashboard for the preferences link', () => {
    const mail = buildAccountWelcomeMail(makeData());
    expect(mail.html).toContain('https://loopgate.com.br/app"');
    const explicit = buildAccountWelcomeMail(makeData({ preferencesUrl: 'https://loopgate.com.br/app/avisos' }));
    expect(explicit.html).toContain('https://loopgate.com.br/app/avisos');
  });

  it('stays inside the e-mail client constraints', () => {
    const mail = buildAccountWelcomeMail(makeData());
    expect(mail.html).toContain('max-width:600px');
    expect(mail.html).toContain('prefers-color-scheme: dark');
    expect(mail.html).not.toContain('<img');
    expect(mail.html).not.toMatch(/position\s*:\s*(absolute|fixed|relative)/);
    expect(mail.html).not.toMatch(/display\s*:\s*(flex|grid)/);
    expect(mail.subject).toBe('Boas-vindas ao LoopGate');
  });
});
