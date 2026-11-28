import { describe, expect, it } from 'vitest';
import { detectKind, htmlToText, parseAmountCents, parseNubankEmail, parsePayerName } from './nubank.parser.js';

const REAL_CREDIT_BODY = `<html><body>
<span>&zwnj; &zwnj; &zwnj;</span>
<div>Transferência recebida</div>
<div>Olá, Niggar</div>
<div>Você recebeu uma transferência de Luis Henrique da Silva Gomes e o valor já está disponível na sua conta Nu Empresas.</div>
<div>Valor recebido</div>
<div>R$&nbsp;190,00</div>
<div>16 NOV às 17:25</div>
<div>Abraços,<br>Equipe Nubank</div>
</body></html>`;

const REAL_DEBIT_BODY = `<html><body>
<div>Transferência realizada</div>
<div>Olá, 68.946.553 LUIS HENRIQUE DA SILVA GOMES</div>
<div>A transferência para LUÍS HENRIQUE DA SILVA GOMES foi realizada com sucesso.</div>
<div>Valor enviado</div>
<div>R$&nbsp;10,28</div>
</body></html>`;

describe('htmlToText', () => {
  it('unwraps markup and entities', () => {
    expect(htmlToText('<p>Voc&ecirc;&nbsp;recebeu</p><div>R$&nbsp;27,00</div>')).toContain('R$ 27,00');
  });

  it('drops script and style blocks', () => {
    expect(htmlToText('<style>p{color:red}</style><p>Pix recebido</p>')).toBe('Pix recebido');
  });

  it('strips the zero-width padding Nubank pads its e-mails with', () => {
    expect(htmlToText('<p>&zwnj; &zwnj; Valor recebido</p>')).toBe('Valor recebido');
  });
});

describe('parseAmountCents', () => {
  it('reads values with thousands separator', () => {
    expect(parseAmountCents('Valor: R$ 1.270,50')).toBe(127050);
  });

  it('prefers the value anchored to "Valor recebido" on a credit', () => {
    const text = 'Limite de R$ 23.500,00\nValor recebido\nR$ 190,00';
    expect(parseAmountCents(text, 'CREDIT')).toBe(19000);
  });

  it('reads values without cents', () => {
    expect(parseAmountCents('R$ 270 em sua conta')).toBe(27000);
  });

  it('returns null without a value', () => {
    expect(parseAmountCents('Sua fatura fechou')).toBeNull();
  });
});

describe('detectKind', () => {
  it('flags the real incoming layout', () => {
    expect(detectKind(htmlToText(REAL_CREDIT_BODY))).toBe('CREDIT');
  });

  it('flags the real outgoing layout', () => {
    expect(detectKind(htmlToText(REAL_DEBIT_BODY))).toBe('DEBIT');
  });

  it('stays unknown on marketing copy', () => {
    expect(detectKind('Vem feriado por aí. Confira os serviços disponíveis.')).toBe('UNKNOWN');
  });

  it('stays unknown when both sides appear', () => {
    expect(detectKind('Transferência recebida e transferência enviada')).toBe('UNKNOWN');
  });
});

describe('parsePayerName', () => {
  it('stops at the connective instead of swallowing the sentence', () => {
    const text = htmlToText(REAL_CREDIT_BODY);
    expect(parsePayerName(text)).toBe('Luis Henrique da Silva Gomes');
  });

  it('reads the labelled payer', () => {
    expect(parsePayerName('Quem te enviou: Maria Aparecida de Souza\nCPF ***.123.456-**')).toBe('Maria Aparecida de Souza');
  });

  it('ignores Nubank itself', () => {
    expect(parsePayerName('Mensagem de Nubank para você')).toBeNull();
  });

  it('returns null for a single word', () => {
    expect(parsePayerName('Pagador: Luis')).toBeNull();
  });
});

describe('parseNubankEmail', () => {
  it('parses the real incoming Pix notification', () => {
    const parsed = parseNubankEmail('Você recebeu uma transferência pelo Pix', REAL_CREDIT_BODY);
    expect(parsed.kind).toBe('CREDIT');
    expect(parsed.amountCents).toBe(19000);
    expect(parsed.payerName).toBe('Luis Henrique da Silva Gomes');
  });

  it('parses the real outgoing notification without a payer', () => {
    const parsed = parseNubankEmail('Transferência realizada com sucesso', REAL_DEBIT_BODY);
    expect(parsed.kind).toBe('DEBIT');
    expect(parsed.amountCents).toBe(1028);
    expect(parsed.payerName).toBeNull();
  });

  it('never reads a marketing e-mail as a credit', () => {
    const parsed = parseNubankEmail('Vamos atualizar alguns limites da sua conta', '<p>A gente atualizou seus limites Pix para R$ 23.500,00</p>');
    expect(parsed.kind).not.toBe('CREDIT');
  });

  it('keeps the masked document when the bank sends it', () => {
    const parsed = parseNubankEmail('Você recebeu uma transferência pelo Pix', '<p>Você recebeu uma transferência de Ana Paula Ribeiro</p><p>Valor recebido</p><p>R$ 27,00</p><p>CPF ***.123.456-**</p>');
    expect(parsed.payerDocument).toBe('***.123.456-**');
  });
});
