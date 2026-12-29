import { describe, expect, it } from 'vitest';
import {
  BLOCKED_HOSTS,
  IP_LOGGER_HOSTS,
  SHORTENER_HOSTS,
  inspectLink,
  isIpLogger,
  isShortener,
} from './link-safety.js';

const SAFE = { safe: true, threat: null };

describe('inspectLink por categoria de ameaca', () => {
  it('marca esquema nao permitido', () => {
    expect(inspectLink('javascript:alert(document.cookie)')).toEqual({ safe: false, threat: 'SCHEME' });
    expect(inspectLink('data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==')).toEqual({
      safe: false,
      threat: 'SCHEME',
    });
    expect(inspectLink('file:///C:/Windows/System32/cmd.exe')).toEqual({ safe: false, threat: 'SCHEME' });
    expect(inspectLink('blob:https://exemplo.com/8f0a-1')).toEqual({ safe: false, threat: 'SCHEME' });
  });

  it('marca url que nao parseia', () => {
    expect(inspectLink('nao e uma url')).toEqual({ safe: false, threat: 'SCHEME' });
    expect(inspectLink('   ')).toEqual({ safe: false, threat: 'SCHEME' });
    expect(inspectLink('https://')).toEqual({ safe: false, threat: 'SCHEME' });
  });

  it('marca credenciais embutidas antes de qualquer outra regra', () => {
    expect(inspectLink('https://instagram.com@185.230.63.107/login')).toEqual({
      safe: false,
      threat: 'CREDENTIALS',
    });
    expect(inspectLink('https://user:senha123@exemplo.com/painel')).toEqual({
      safe: false,
      threat: 'CREDENTIALS',
    });
  });

  it('marca host que e ip literal', () => {
    expect(inspectLink('http://185.230.63.107/instagram/login.php')).toEqual({ safe: false, threat: 'IP_HOST' });
    expect(inspectLink('http://192.168.0.14:8080/painel')).toEqual({ safe: false, threat: 'IP_HOST' });
    expect(inspectLink('http://[2001:db8::1]/perfil')).toEqual({ safe: false, threat: 'IP_HOST' });
  });

  it('marca punycode e caractere homografo', () => {
    expect(inspectLink('https://xn--instagam-o2a.com/login')).toEqual({ safe: false, threat: 'HOMOGRAPH' });
    expect(inspectLink('https://instagrám.com/login')).toEqual({ safe: false, threat: 'HOMOGRAPH' });
  });

  it('marca ip logger e grabber', () => {
    expect(inspectLink('https://grabify.link/a1b2c3')).toEqual({ safe: false, threat: 'IP_LOGGER' });
    expect(inspectLink('https://iplogger.org/1AbCd')).toEqual({ safe: false, threat: 'IP_LOGGER' });
    expect(inspectLink('https://2no.co/4Xy7')).toEqual({ safe: false, threat: 'IP_LOGGER' });
    expect(inspectLink('https://yourmy.monster/perfil')).toEqual({ safe: false, threat: 'IP_LOGGER' });
  });

  it('marca host de blocklist', () => {
    expect(inspectLink('https://login.000webhostapp.com/instagram')).toEqual({ safe: false, threat: 'BLOCKLIST' });
    expect(inspectLink('https://conta-segura.ngrok-free.app/entrar')).toEqual({ safe: false, threat: 'BLOCKLIST' });
  });

  it('marca encurtador e cloaker', () => {
    expect(inspectLink('https://cutt.ly/aBcDeF')).toEqual({ safe: false, threat: 'SHORTENER' });
    expect(inspectLink('https://bit.ly/3xKmQp')).toEqual({ safe: false, threat: 'SHORTENER' });
    expect(inspectLink('https://linkvertise.com/12345/meu-link')).toEqual({ safe: false, threat: 'SHORTENER' });
    expect(inspectLink('https://is.gd/9kLm2')).toEqual({ safe: false, threat: 'SHORTENER' });
  });

  it('marca caminho com executavel', () => {
    expect(inspectLink('https://cdn.exemplo.com/arquivos/foto.jpg.exe')).toEqual({
      safe: false,
      threat: 'EXECUTABLE',
    });
    expect(inspectLink('https://meusite.com.br/downloads/instagram-pro.apk')).toEqual({
      safe: false,
      threat: 'EXECUTABLE',
    });
    expect(inspectLink('https://arquivos.exemplo.net/boleto.pdf%2Escr')).toEqual({
      safe: false,
      threat: 'EXECUTABLE',
    });
  });

  it('marca dominio sosia de marca grande', () => {
    expect(inspectLink('https://instagram-login.co/entrar')).toEqual({ safe: false, threat: 'LOOKALIKE' });
    expect(inspectLink('https://nubank-seguro.net/app')).toEqual({ safe: false, threat: 'LOOKALIKE' });
    expect(inspectLink('https://www.correios-rastreio.site/taxa')).toEqual({ safe: false, threat: 'LOOKALIKE' });
    expect(inspectLink('https://steam-giveaway.ru/claim')).toEqual({ safe: false, threat: 'LOOKALIKE' });
    expect(inspectLink('https://instagram.com.verificacao.xyz/login')).toEqual({
      safe: false,
      threat: 'LOOKALIKE',
    });
  });
});

describe('inspectLink com urls legitimas', () => {
  const legitimas = [
    'https://instagram.com/luis.h',
    'https://l.instagram.com/?u=https%3A%2F%2Fexemplo.com',
    'https://help.instagram.com/contact',
    'https://x.com/luish',
    'https://www.youtube.com/@canal',
    'https://github.com/luish/prolink',
    'https://open.spotify.com/artist/4gzpq5DPGxSnKTe4SA8HAU',
    'https://t.me/meucanal',
    'https://wa.me/5511999999999',
    'https://privacy.com.br/profile/fulana',
    'https://onlyfans.com/fulana',
    'https://pornhub.com/model/fulana',
    'https://www.xvideos.com/profiles/fulana',
    'https://fansly.com/fulana',
    'https://store.steampowered.com/app/440',
    'https://www.netflix.com/browse',
    'https://www.tiktok.com/@creator',
    'https://www.nubank.com.br/ajuda',
    'https://www.itau.com.br/creditoimobiliario',
    'https://rastreamento.correios.com.br/app/index.php',
    'https://produto.mercadolivre.com.br/MLB-123',
    'https://meusite.com.br/portfolio',
    'mailto:contato@exemplo.com.br',
  ];

  for (const url of legitimas) {
    it(`mantem segura a url ${url}`, () => {
      expect(inspectLink(url)).toEqual(SAFE);
    });
  }

  it('aceita host sem esquema e com ponto final', () => {
    expect(inspectLink('instagram.com/luis.h')).toEqual(SAFE);
    expect(inspectLink('https://exemplo.com./contato')).toEqual(SAFE);
    expect(inspectLink('exemplo.com.')).toEqual(SAFE);
  });

  it('nao marca palavra que apenas comeca com nome de marca', () => {
    expect(inspectLink('https://itaunas.com.br/pousada')).toEqual(SAFE);
    expect(inspectLink('https://steamcommunity.com/id/fulano')).toEqual(SAFE);
  });
});

describe('normalizacao de host', () => {
  it('ignora maiusculas', () => {
    expect(inspectLink('HTTPS://GRABIFY.LINK/XYZ')).toEqual({ safe: false, threat: 'IP_LOGGER' });
    expect(inspectLink('https://Cutt.LY/aBcDeF')).toEqual({ safe: false, threat: 'SHORTENER' });
  });

  it('casa subdominio com o dominio da lista', () => {
    expect(inspectLink('https://algo.grabify.link/abc')).toEqual({ safe: false, threat: 'IP_LOGGER' });
    expect(inspectLink('https://promo.sub.iplogger.com/x')).toEqual({ safe: false, threat: 'IP_LOGGER' });
    expect(isIpLogger('algo.grabify.link')).toBe(true);
    expect(isShortener('go.bit.ly')).toBe(true);
  });

  it('ignora www e ponto final no host suspeito', () => {
    expect(inspectLink('https://www.grabify.link./abc')).toEqual({ safe: false, threat: 'IP_LOGGER' });
  });
});

describe('helpers e listas', () => {
  it('isShortener e isIpLogger aceitam host cru', () => {
    expect(isShortener('WWW.TinyURL.com.')).toBe(true);
    expect(isShortener('instagram.com')).toBe(false);
    expect(isIpLogger('IPLogger.ORG')).toBe(true);
    expect(isIpLogger('exemplo.com.br')).toBe(false);
  });

  it('listas estao preenchidas e sem sobreposicao', () => {
    expect(SHORTENER_HOSTS.size).toBeGreaterThan(40);
    expect(IP_LOGGER_HOSTS.size).toBeGreaterThan(40);
    expect(BLOCKED_HOSTS.size).toBeGreaterThan(10);
    for (const host of SHORTENER_HOSTS) {
      expect(IP_LOGGER_HOSTS.has(host)).toBe(false);
      expect(BLOCKED_HOSTS.has(host)).toBe(false);
    }
    for (const host of IP_LOGGER_HOSTS) {
      expect(BLOCKED_HOSTS.has(host)).toBe(false);
    }
  });
});
