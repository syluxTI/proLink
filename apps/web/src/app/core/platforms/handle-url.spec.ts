import { inputFromLink, linkFromInput, safeLink } from './handle-url';

describe('handle-url', () => {
  it('monta o endereco a partir do nome na rede', () => {
    expect(linkFromInput('INSTAGRAM', '@loopgate')).toBe('https://instagram.com/loopgate');
    expect(linkFromInput('SUBSTACK', 'loop')).toBe('https://loop.substack.com');
    expect(linkFromInput('EMAIL', 'oi@loopgate.app')).toBe('mailto:oi@loopgate.app');
    expect(linkFromInput('INSTAGRAM', '   ')).toBeNull();
    expect(linkFromInput('INSTAGRAM', 'duas palavras')).toBeNull();
    expect(linkFromInput('EMAIL', 'semarroba')).toBeNull();
  });

  it('aceita link completo nas redes sem nome no endereco', () => {
    expect(linkFromInput('CUSTOM', 'https://exemplo.com/a')).toBe('https://exemplo.com/a');
    expect(linkFromInput('WEBSITE', 'exemplo.com')).toBe('https://exemplo.com');
    expect(linkFromInput('CUSTOM', 'htt')).toBeNull();
  });

  it('devolve ao campo o que foi digitado', () => {
    expect(inputFromLink('INSTAGRAM', 'https://instagram.com/loopgate')).toBe('loopgate');
    expect(inputFromLink('SPOTIFY', 'https://open.spotify.com/artist/x')).toBe('https://open.spotify.com/artist/x');
    expect(inputFromLink('INSTAGRAM', null)).toBe('');
  });

  it('recusa esquemas perigosos e valores que nao sao texto', () => {
    expect(safeLink('javascript:alert(1)')).toBeNull();
    expect(safeLink('data:text/html,x')).toBeNull();
    expect(safeLink(42)).toBeNull();
    expect(safeLink(' https://ok.com ')).toBe('https://ok.com');
  });
});
