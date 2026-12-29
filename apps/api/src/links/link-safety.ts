export type LinkThreat =
  | 'SHORTENER'
  | 'IP_LOGGER'
  | 'BLOCKLIST'
  | 'HOMOGRAPH'
  | 'IP_HOST'
  | 'CREDENTIALS'
  | 'SCHEME'
  | 'EXECUTABLE'
  | 'LOOKALIKE'
  | 'SAFE_BROWSING';

export interface LinkSafety {
  safe: boolean;
  threat: LinkThreat | null;
}

export const SHORTENER_HOSTS: ReadonlySet<string> = new Set([
  'bit.ly',
  'bitly.com',
  'j.mp',
  'bit.do',
  'tinyurl.com',
  'tiny.one',
  'tiny.cc',
  'cutt.ly',
  'cutt.us',
  'is.gd',
  'v.gd',
  'soo.gd',
  's.id',
  't.ly',
  'rebrand.ly',
  'shorturl.at',
  'rb.gy',
  'ow.ly',
  'buff.ly',
  'goo.gl',
  'goo.su',
  'qrco.de',
  't.co',
  'lnkd.in',
  'clck.ru',
  'vk.cc',
  'surl.li',
  'shrtco.de',
  'urlz.fr',
  'da.gd',
  'tr.im',
  'snip.ly',
  'shorte.st',
  'sh.st',
  'clk.sh',
  'adf.ly',
  'adfoc.us',
  'bc.vc',
  'linkvertise.com',
  'link-to.net',
  'direct-link.net',
  'ouo.io',
  'ouo.press',
  'exe.io',
  'exey.io',
  'za.gl',
  'cuty.io',
  'shrinkme.io',
  'gplinks.co',
  'droplink.co',
  'mboost.me',
  'work.ink',
  'boost.ink',
  'sub2unlock.com',
  'lootlinks.co',
  'loot-link.com',
  'linkpays.in',
  'clicksfly.com',
]);

export const IP_LOGGER_HOSTS: ReadonlySet<string> = new Set([
  'iplogger.org',
  'iplogger.com',
  'iplogger.ru',
  'iplogger.co',
  'iplogger.net',
  'iplogger.info',
  'iplogger.io',
  'iplis.ru',
  'ipgrabber.ru',
  'ipgraber.ru',
  '02ip.ru',
  'ezstat.ru',
  'maper.info',
  '2no.co',
  'yip.su',
  'ps3cfw.com',
  'ythingy.com',
  'tracker.iplocation.net',
  'grabify.link',
  'grabify.org',
  'grabify.world',
  'blasze.com',
  'blasze.tk',
  'whatstheirip.com',
  'bmwforum.co',
  'spottyfly.com',
  'leancoding.co',
  'stopify.co',
  'freegiftcards.co',
  'joinmy.site',
  'fortnitechat.site',
  'fortnight.space',
  'catsnthings.fun',
  'catsnthing.com',
  'crabrave.pw',
  'curiouscat.club',
  'datasig.io',
  'datauth.io',
  'dateing.club',
  'gaming-at-my.best',
  'gamingfun.me',
  'headshot.monster',
  'imageshare.best',
  'locations.quest',
  'lovebird.guru',
  'trulove.guru',
  'truelove.guru',
  'mypic.icu',
  'otherhalf.life',
  'partpicker.shop',
  'progaming.monster',
  'programming.monster',
  'screenshare.host',
  'screenshare.pics',
  'noodshare.pics',
  'screenshot.best',
  'shrekis.life',
  'sherkis.life',
  'sportshub.bar',
  'xda-developers.us',
  'yourmy.monster',
  'cheapcinema.club',
  'shhh.lol',
]);

export const BLOCKED_HOSTS: ReadonlySet<string> = new Set([
  'roblox.com.lv',
  'gyazo.nl',
  'webresolver.nl',
  'xn--yutube-iqc.com',
  'ngrok.io',
  'ngrok.app',
  'ngrok-free.app',
  'trycloudflare.com',
  'serveo.net',
  'loca.lt',
  'localhost.run',
  'pagekite.me',
  'telebit.io',
  '000webhostapp.com',
  'byethost.com',
  'rf.gd',
  'epizy.com',
  'infinityfreeapp.com',
]);

const ALLOWED_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:', 'mailto:']);

const EXECUTABLE_EXTENSIONS: ReadonlySet<string> = new Set([
  'exe',
  'scr',
  'apk',
  'bat',
  'cmd',
  'msi',
  'jar',
  'vbs',
  'vbe',
  'jse',
  'ps1',
  'hta',
  'pif',
  'dll',
  'lnk',
  'reg',
]);

const MULTI_PART_SUFFIXES: ReadonlySet<string> = new Set([
  'com.br',
  'net.br',
  'org.br',
  'gov.br',
  'edu.br',
  'art.br',
  'blog.br',
  'app.br',
  'com.ar',
  'com.mx',
  'com.co',
  'com.pe',
  'com.uy',
  'com.py',
  'com.bo',
  'com.ve',
  'com.pt',
  'com.es',
  'co.uk',
  'org.uk',
  'me.uk',
  'com.au',
  'net.au',
  'org.au',
  'co.nz',
  'co.jp',
  'co.kr',
  'co.in',
  'com.tr',
  'com.ua',
  'com.cn',
  'com.hk',
  'com.sg',
  'com.my',
  'com.ph',
  'co.za',
  'com.lv',
]);

interface Brand {
  readonly name: string;
  readonly official: readonly string[];
}

const BRANDS: readonly Brand[] = [
  { name: 'instagram', official: ['instagram.com', 'cdninstagram.com', 'instagr.am'] },
  { name: 'whatsapp', official: ['whatsapp.com', 'whatsapp.net', 'wa.me'] },
  { name: 'facebook', official: ['facebook.com', 'facebook.net', 'fbcdn.net', 'fb.com', 'fb.me', 'm.me'] },
  { name: 'tiktok', official: ['tiktok.com', 'tiktokcdn.com', 'tiktokv.com', 'byteoversea.com'] },
  { name: 'nubank', official: ['nubank.com.br', 'nubank.com', 'nu.com.br', 'nu.com'] },
  { name: 'itau', official: ['itau.com.br', 'itau.com', 'itaucard.com.br', 'itauempresas.com.br'] },
  {
    name: 'bradesco',
    official: ['bradesco.com.br', 'bradesco.com', 'bradescocartoes.com.br', 'bradescoseguros.com.br'],
  },
  { name: 'correios', official: ['correios.com.br'] },
  { name: 'mercadolivre', official: ['mercadolivre.com.br', 'mercadolivre.com', 'mercadopago.com.br'] },
  { name: 'steam', official: ['steampowered.com', 'steamcommunity.com', 'steamstatic.com', 'steamgames.com'] },
  { name: 'roblox', official: ['roblox.com', 'rbxcdn.com', 'robloxlabs.com'] },
  { name: 'netflix', official: ['netflix.com', 'netflix.net', 'nflxvideo.net', 'nflximg.net'] },
];

function safeResult(): LinkSafety {
  return { safe: true, threat: null };
}

function unsafe(threat: LinkThreat): LinkSafety {
  return { safe: false, threat };
}

export function normalizeHost(host: string): string {
  let value = host.trim().toLowerCase();
  while (value.endsWith('.')) value = value.slice(0, -1);
  if (value.startsWith('www.')) value = value.slice(4);
  return value;
}

function matchesSuffix(host: string, entries: ReadonlySet<string>): boolean {
  if (!host) return false;
  if (entries.has(host)) return true;
  let rest = host;
  for (;;) {
    const dot = rest.indexOf('.');
    if (dot < 0) return false;
    rest = rest.slice(dot + 1);
    if (!rest) return false;
    if (entries.has(rest)) return true;
  }
}

export function isShortener(host: string): boolean {
  return matchesSuffix(normalizeHost(host), SHORTENER_HOSTS);
}

export function isIpLogger(host: string): boolean {
  return matchesSuffix(normalizeHost(host), IP_LOGGER_HOSTS);
}

export function isBlocked(host: string): boolean {
  return matchesSuffix(normalizeHost(host), BLOCKED_HOSTS);
}

function isIpHost(host: string): boolean {
  if (!host) return false;
  if (host.startsWith('[')) return true;
  if (/^\d+$/.test(host)) return true;
  if (/^0x[0-9a-f]+$/i.test(host)) return true;
  const parts = host.split('.');
  if (parts.length !== 4) return false;
  return parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

function isHomograph(host: string): boolean {
  if (!host) return false;
  if (/[^!-~]/.test(host)) return true;
  return host.split('.').some((label) => label.startsWith('xn--'));
}

export function registrableDomain(host: string): string {
  const labels = normalizeHost(host).split('.').filter(Boolean);
  if (labels.length <= 2) return labels.join('.');
  const lastTwo = labels.slice(-2).join('.');
  const size = MULTI_PART_SUFFIXES.has(lastTwo) ? 3 : 2;
  return labels.slice(-size).join('.');
}

function letterRuns(host: string): Set<string> {
  const runs = new Set<string>();
  for (const label of host.split('.')) {
    for (const run of label.split(/[^a-z]+/)) {
      if (run) runs.add(run);
    }
  }
  return runs;
}

function isLookalike(host: string): boolean {
  if (!host) return false;
  const runs = letterRuns(host);
  const registrable = registrableDomain(host);
  for (const brand of BRANDS) {
    if (!runs.has(brand.name)) continue;
    if (brand.official.includes(registrable)) continue;
    return true;
  }
  return false;
}

function hasExecutablePath(pathname: string): boolean {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    decoded = pathname;
  }
  const segments = decoded.split('/').filter(Boolean);
  const last = segments.at(-1);
  if (!last) return false;
  const dot = last.lastIndexOf('.');
  if (dot <= 0) return false;
  return EXECUTABLE_EXTENSIONS.has(last.slice(dot + 1).toLowerCase());
}

function parse(rawUrl: string): URL | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    return new URL(withScheme);
  } catch {
    return null;
  }
}

export function inspectLink(rawUrl: string): LinkSafety {
  const url = parse(rawUrl);
  if (!url) return unsafe('SCHEME');
  if (!ALLOWED_PROTOCOLS.has(url.protocol)) return unsafe('SCHEME');
  if (url.username || url.password) return unsafe('CREDENTIALS');
  if (url.protocol === 'mailto:') return safeResult();

  const host = normalizeHost(url.hostname);
  if (!host) return unsafe('SCHEME');
  if (isIpHost(host)) return unsafe('IP_HOST');
  if (isHomograph(host)) return unsafe('HOMOGRAPH');
  if (matchesSuffix(host, IP_LOGGER_HOSTS)) return unsafe('IP_LOGGER');
  if (matchesSuffix(host, BLOCKED_HOSTS)) return unsafe('BLOCKLIST');
  if (matchesSuffix(host, SHORTENER_HOSTS)) return unsafe('SHORTENER');
  if (hasExecutablePath(url.pathname)) return unsafe('EXECUTABLE');
  if (isLookalike(host)) return unsafe('LOOKALIKE');

  return safeResult();
}
