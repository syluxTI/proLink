import { describe, expect, it } from 'vitest';
import { detectKind, htmlToText, parseAmountCents, parseNubankEmail, parsePayerName } from './nubank.parser.js';

describe('htmlToText', () => {
  it('unwraps markup and entities', () => {
    expect(htmlToText('<p>Voc&ecirc;&nbsp;recebeu</p><div>R$&nbsp;27,00</div>')).toContain('R$ 27,00');
  });

  it('drops script and style blocks', () => {
    expect(htmlToText('<style>p{color:red}</style><p>Pix recebido</p>')).toBe('Pix recebido');
  });
});

describe('parseAmountCents', () => {
  it('reads values with thousands separator', () => {
    expect(parseAmountCents('Valor: R$ 1.270,50')).toBe(127050);
  });

  it('reads plain values', () => {
    expect(parseAmountCents('R$ 27,00 recebidos')).toBe(2700);
  });

  it('reads values without cents', () => {
    expect(parseAmountCents('R$ 270 em sua conta')).toBe(27000);
  });

  it('returns null without a value', () => {
    expect(parseAmountCents('Sua fatura fechou')).toBeNull();
  });
});

describe('detectKind', () => {
  it('flags incoming transfers', () => {
    expect(detectKind('Você recebeu uma transferência')).toBe('CREDIT');
  });

  it('flags outgoing transfers', () => {
    expect(detectKind('Transferência enviada com sucesso')).toBe('DEBIT');
  });

  it('stays unknown when both or neither appear', () => {
    expect(detectKind('Resumo da sua conta')).toBe('UNKNOWN');
    expect(detectKind('Você recebeu o comprovante do pagamento efetuado')).toBe('UNKNOWN');
  });
});

describe('parsePayerName', () => {
  it('reads the labelled payer', () => {
    expect(parsePayerName('Quem te enviou: Luis Henrique Gomes\nCPF ***.123.456-**')).toBe('Luis Henrique Gomes');
  });

  it('reads the inline "de" form', () => {
    expect(parsePayerName('Você recebeu uma transferência de Maria da Silva Souza')).toBe('Maria da Silva Souza');
  });

  it('ignores Nubank itself', () => {
    expect(parsePayerName('Mensagem de Nubank para você')).toBeNull();
  });

  it('returns null for a single word', () => {
    expect(parsePayerName('Pagador: Luis')).toBeNull();
  });
});

describe('parseNubankEmail', () => {
  it('parses a realistic incoming Pix notification', () => {
    const parsed = parseNubankEmail(
      'Você recebeu uma transferência de R$ 27,00',
      `<html><body><h1>Pix recebido</h1>
       <p>Valor: <strong>R$&nbsp;27,00</strong></p>
       <p>Quem te enviou: Luis Henrique Gomes</p>
       <p>CPF: ***.123.456-**</p>
       </body></html>`,
    );
    expect(parsed.kind).toBe('CREDIT');
    expect(parsed.amountCents).toBe(2700);
    expect(parsed.payerName).toBe('Luis Henrique Gomes');
    expect(parsed.payerDocument).toBe('***.123.456-**');
  });

  it('marks an outgoing transfer as debit', () => {
    const parsed = parseNubankEmail('Transferência enviada', '<p>Você enviou R$ 27,00 para Maria Souza</p>');
    expect(parsed.kind).toBe('DEBIT');
  });
});
